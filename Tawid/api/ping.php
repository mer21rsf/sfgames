<?php
// Lets the app find this server on the network.
header('Content-Type: application/json'); header('Access-Control-Allow-Origin: *');
echo json_encode(['game' => 'Tawid', 'ok' => true]);
