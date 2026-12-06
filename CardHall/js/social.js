// Chat + voice for LAN rooms.
// Chat goes through CardHall/api/social.php. Voice uses WebRTC: every player in voice connects
// directly to every other player on the Wi-Fi (the server only passes the "handshake").
// You can keep your mic muted and still hear everyone whose mic is on.
//
// Note: browsers only allow the MICROPHONE on https:// pages (or localhost).
// Listening works on plain http:// too. See README → "Voice chat (HTTPS)".

export class Social {
  constructor(net, ui) {
    this.net = net; this.ui = ui;           // ui: { onChat(msgs, first), onVoice(members), onSpeaking(map), onError(msg), onNeedTap() }
    this.room = null; this.chatAfter = 0; this.sigAfter = 0; this.timer = null; this.busy = false;
    this.inVoice = false; this.muted = true; this.mic = null; this.peers = new Map(); this.members = [];
    this.me = -1; this.speaking = {}; this.iceServers = [];   // LAN only: no STUN/TURN needed
  }

  start(room) {
    if (this.room && this.room.code === room.code && this.timer) return;
    this.stop();
    this.room = room; this.chatAfter = 0; this.sigAfter = 0;
    this.loop();
  }
  stop() {
    clearTimeout(this.timer); this.timer = null;
    if (this.inVoice) this.leaveVoice();
    this.room = null;
  }
  loop() {
    clearTimeout(this.timer);
    if (!this.room) return;
    this.poll().finally(() => {
      if (!this.room) return;
      const busyVoice = this.inVoice && [...this.peers.values()].some(p => p.pc.connectionState !== 'connected');
      this.timer = setTimeout(() => this.loop(), busyVoice ? 450 : this.inVoice ? 800 : 1200);
    });
  }

  async poll() {
    if (this.busy || !this.room) return;
    this.busy = true;
    try {
      const res = await this.net.call('social.php', {
        a: 'poll', code: this.room.code, token: this.room.token,
        chatAfter: this.chatAfter, sigAfter: this.sigAfter, voice: this.inVoice, muted: this.muted
      });
      this.me = res.me;
      if (res.chat.length) {
        const first = this.chatAfter === 0;
        this.chatAfter = res.chat[res.chat.length - 1].id;
        this.ui.onChat(res.chat, first);
      } else if (this.chatAfter === 0) this.chatAfter = -1;   // empty room: later messages are "new"
      this.members = res.voice;
      this.ui.onVoice(res.voice);
      if (this.inVoice) {
        for (const s of res.signals) { this.sigAfter = Math.max(this.sigAfter, s.id); await this.onSignal(s); }
        this.syncPeers();
      }
    } catch { /* the game loop already shows "Reconnecting…" */ }
    finally { this.busy = false; }
  }

  async sendChat(text) {
    if (!this.room) return;
    await this.net.call('social.php', { a: 'send', code: this.room.code, token: this.room.token, text });
    this.poll();
  }

  // ------------------------------------------------------------ voice
  get canTalk() { return !!(window.isSecureContext && navigator.mediaDevices && navigator.mediaDevices.getUserMedia); }
  get canVoice() { return typeof RTCPeerConnection !== 'undefined'; }

  async joinVoice() {
    if (!this.canVoice) { this.ui.onError('This browser cannot do voice chat.'); return false; }
    this.inVoice = true; this.muted = true;
    if (!this.actx) { const AC = window.AudioContext || window.webkitAudioContext; if (AC) this.actx = new AC(); }
    if (this.actx && this.actx.state === 'suspended') this.actx.resume();
    this.levelTimer = setInterval(() => this.checkLevels(), 160);
    this.poll();
    return true;
  }

  async leaveVoice() {
    if (!this.inVoice) return;
    this.inVoice = false;
    for (const seat of [...this.peers.keys()]) { this.signal(seat, 'bye', {}); this.closePeer(seat); }
    if (this.mic) { this.mic.getTracks().forEach(t => t.stop()); this.mic = null; this.micAnalyser = null; }
    this.muted = true;
    clearInterval(this.levelTimer);
    this.speaking = {}; this.ui.onSpeaking(this.speaking);
    if (this.room) this.net.call('social.php', { a: 'leave', code: this.room.code, token: this.room.token }).catch(() => {});
  }

  /** Turn my microphone on/off. Returns the new muted state. */
  async setMuted(muted) {
    if (!muted && !this.mic) {
      if (!this.canTalk) { this.ui.onError('mic-https'); return true; }
      try {
        this.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      } catch { this.ui.onError('mic-denied'); return true; }
      const track = this.mic.getAudioTracks()[0];
      for (const p of this.peers.values()) this.attachMic(p);
      if (this.actx) { const src = this.actx.createMediaStreamSource(this.mic); this.micAnalyser = this.actx.createAnalyser(); this.micAnalyser.fftSize = 512; src.connect(this.micAnalyser); }
      void track;
    }
    this.muted = muted;
    if (this.mic) this.mic.getAudioTracks().forEach(t => { t.enabled = !muted; });
    this.poll();
    return muted;
  }

  attachMic(p) {
    if (!this.mic) return;
    const track = this.mic.getAudioTracks()[0];
    const tr = p.pc.getTransceivers().find(t => t.receiver && t.receiver.track && t.receiver.track.kind === 'audio') || p.pc.getTransceivers()[0];
    if (tr && tr.sender) tr.sender.replaceTrack(track).catch(() => {});
  }

  syncPeers() {
    const others = this.members.filter(m => m.seat !== this.me).map(m => m.seat);
    for (const seat of others) if (!this.peers.has(seat) && this.me < seat) this.makeOffer(seat);
    for (const seat of [...this.peers.keys()]) if (!others.includes(seat)) this.closePeer(seat);
  }

  newPeer(seat) {
    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    const p = { pc, seat, audio: null, analyser: null, made: Date.now() };
    pc.ontrack = e => {
      const stream = e.streams && e.streams[0] ? e.streams[0] : new MediaStream([e.track]);
      if (!p.audio) {
        p.audio = document.createElement('audio');
        p.audio.autoplay = true; p.audio.setAttribute('playsinline', '');
        p.audio.style.display = 'none'; document.body.appendChild(p.audio);
      }
      p.audio.srcObject = stream;
      p.audio.play().catch(() => this.ui.onNeedTap && this.ui.onNeedTap());
      if (this.actx) {
        try { const src = this.actx.createMediaStreamSource(stream); p.analyser = this.actx.createAnalyser(); p.analyser.fftSize = 512; src.connect(p.analyser); } catch { /* ignore */ }
      }
    };
    pc.onconnectionstatechange = () => {
      if (['failed', 'closed'].includes(pc.connectionState)) this.closePeer(seat);   // the lower seat re-offers on the next poll
    };
    this.peers.set(seat, p);
    return p;
  }

  async makeOffer(seat) {
    const p = this.newPeer(seat);
    try {
      p.pc.addTransceiver('audio', { direction: 'sendrecv' });
      this.attachMic(p);
      await p.pc.setLocalDescription(await p.pc.createOffer());
      await iceDone(p.pc);
      this.signal(seat, 'offer', { sdp: p.pc.localDescription });
    } catch { this.closePeer(seat); }
  }

  async onSignal(s) {
    try {
      if (s.kind === 'offer') {
        if (this.peers.has(s.from)) this.closePeer(s.from);
        const p = this.newPeer(s.from);
        await p.pc.setRemoteDescription(s.data.sdp);
        p.pc.getTransceivers().forEach(t => { try { t.direction = 'sendrecv'; } catch { /* ignore */ } });
        this.attachMic(p);
        await p.pc.setLocalDescription(await p.pc.createAnswer());
        await iceDone(p.pc);
        this.signal(s.from, 'answer', { sdp: p.pc.localDescription });
      } else if (s.kind === 'answer') {
        const p = this.peers.get(s.from);
        if (p && p.pc.signalingState === 'have-local-offer') await p.pc.setRemoteDescription(s.data.sdp);
      } else if (s.kind === 'bye') this.closePeer(s.from);
    } catch { this.closePeer(s.from); }
  }

  signal(to, kind, data) {
    if (!this.room) return;
    this.net.call('social.php', { a: 'signal', code: this.room.code, token: this.room.token, to, kind, data }).catch(() => {});
  }

  closePeer(seat) {
    const p = this.peers.get(seat);
    if (!p) return;
    this.peers.delete(seat);
    try { p.pc.close(); } catch { /* ignore */ }
    if (p.audio) { p.audio.srcObject = null; p.audio.remove(); }
  }

  /** Call from a tap if the browser blocked autoplay of voices (iPhone). */
  resumeAudio() {
    if (this.actx && this.actx.state === 'suspended') this.actx.resume();
    for (const p of this.peers.values()) if (p.audio) p.audio.play().catch(() => {});
  }

  checkLevels() {
    const buf = new Uint8Array(256);
    const level = an => { if (!an) return 0; an.getByteTimeDomainData(buf); let s = 0; for (const v of buf) { const d = (v - 128) / 128; s += d * d; } return Math.sqrt(s / buf.length); };
    const next = {};
    for (const p of this.peers.values()) {
      const m = this.members.find(x => x.seat === p.seat);
      if (m && !m.muted && level(p.analyser) > 0.035) next[p.seat] = true;
    }
    if (!this.muted && level(this.micAnalyser) > 0.035) next[this.me] = true;
    const changed = Object.keys(next).join() !== Object.keys(this.speaking).join();
    this.speaking = next;
    if (changed) this.ui.onSpeaking(next);
  }
}

// Wait until the browser has listed its network addresses (fast on a LAN), max 2.5 s.
function iceDone(pc) {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise(res => {
    const t = setTimeout(res, 2500);
    pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); res(); } });
  });
}
