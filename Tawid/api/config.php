<?php
// Tawid! — shared settings and database (SQLite, created automatically in ../data)
ini_set('display_errors', '0'); error_reporting(0);
header('Content-Type: application/json; charset=utf-8'); header('Cache-Control: no-store');
function db() {
  static $pdo = null; if ($pdo) return $pdo;
  $dir = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'data';
  if (!is_dir($dir)) @mkdir($dir, 0775, true);
  $pdo = new PDO('sqlite:' . $dir . DIRECTORY_SEPARATOR . 'tawid.sqlite');
  $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
  $pdo->exec('PRAGMA journal_mode=WAL');
  $pdo->exec('CREATE TABLE IF NOT EXISTS scores (id INTEGER PRIMARY KEY, name TEXT, char TEXT, score INTEGER, coins INTEGER, secs INTEGER, ip TEXT, day TEXT, at INTEGER)');
  $pdo->exec('CREATE INDEX IF NOT EXISTS sc_day ON scores(day, score)');
  return $pdo;
}
function out($a, $code = 200) { http_response_code($code); echo json_encode($a); exit; }
function today() { return date('Y-m-d'); }
