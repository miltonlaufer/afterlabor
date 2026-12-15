<?php
// Compatible with the legacy PHP host. Store snapshots outside the document root.
const TRENDS_VERSION = 4;
const TRENDS_HOSTILE_FREQUENCY_VERSION = 3;
const TRENDS_HOSTILE_AI = 10;
const TRENDS_INTERVAL = 5;
const TRENDS_METRICS = 28;

function trends_reply($status, $value)
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($value);
}

function trends_valid($row, $presets)
{
    if (!is_array($row) || !isset($row['version'], $row['preset'], $row['run'], $row['year'], $row['adjusted'], $row['values'])
        || !in_array($row['version'], array(1, 2, TRENDS_HOSTILE_FREQUENCY_VERSION, TRENDS_VERSION), true) || !in_array($row['preset'], $presets, true)
        || !is_string($row['run']) || !preg_match('/^[a-f0-9]{32}$/D', $row['run'])
        || !is_int($row['year']) || $row['year'] < TRENDS_INTERVAL || $row['year'] > 200 || $row['year'] % TRENDS_INTERVAL !== 0
        || !is_bool($row['adjusted']) || !is_array($row['values']) || array_keys($row['values']) !== range(0, TRENDS_METRICS - 1)) return false;
    for ($i = 0; $i < TRENDS_METRICS; $i++) {
        if (!isset($row['values'][$i])) return false;
        $value = $row['values'][$i];
        if ((!is_int($value) && !is_float($value)) || !is_finite($value) || abs($value) > ($i === 26 ? 100000000000 : 50)) return false;
    }
    return $row['version'] < TRENDS_HOSTILE_FREQUENCY_VERSION || in_array((float) $row['values'][TRENDS_HOSTILE_AI], array(0.0, 1.0), true);
}

function trends_open($directory)
{
    if (!is_dir($directory) && !@mkdir($directory, 0700, true) && !is_dir($directory)) {
        throw new RuntimeException('Cannot create trend directory');
    }
    $db = new PDO('sqlite:' . $directory . '/trends.sqlite3');
    $db->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    $db->exec('PRAGMA busy_timeout = 1500');
    if ((int) $db->query('PRAGMA user_version')->fetchColumn() === 0) {
        $schema = file_get_contents(__DIR__ . '/preset-trends-schema.sql');
        if ($schema === false) throw new RuntimeException('Missing trend schema');
        $db->exec($schema);
    }
    return $db;
}

function trends_summarize($db, $presets, $version)
{
    $scenarios = array_fill_keys($presets, array());
    $query = $db->prepare('SELECT * FROM trend_totals WHERE version = ? ORDER BY preset, year');
    $query->execute(array($version));
    while ($row = $query->fetch(PDO::FETCH_ASSOC)) {
        $count = (int) $row['samples'];
        $values = array();
        for ($i = 0; $i < TRENDS_METRICS; $i++) $values[] = $row['m' . $i] / $count;
        $scenarios[$row['preset']][] = array('year' => (int) $row['year'], 'samples' => $count,
            'adjustedSamples' => (int) $row['adjusted_samples'], 'values' => $values);
    }
    return $scenarios;
}

function trends_save($db, $row)
{
    $key = array($row['version'], $row['preset'], $row['year']);
    $adjusted = (int) $row['adjusted'];
    $db->beginTransaction();
    try {
        $insert = $db->prepare('INSERT OR IGNORE INTO trend_snapshots
            (version, preset, year, run, adjusted, metrics_json) VALUES (?, ?, ?, ?, ?, ?)');
        $insert->execute(array_merge($key, array($row['run'], $adjusted, json_encode($row['values']))));
        if ($insert->rowCount()) {
            $db->prepare('INSERT OR IGNORE INTO trend_totals (version, preset, year) VALUES (?, ?, ?)')->execute($key);
            $sums = array();
            for ($i = 0; $i < TRENDS_METRICS; $i++) $sums[] = 'm' . $i . ' = m' . $i . ' + ?';
            $update = $db->prepare('UPDATE trend_totals SET samples = samples + 1,
                adjusted_samples = adjusted_samples + ?, ' . implode(', ', $sums) . '
                WHERE version = ? AND preset = ? AND year = ?');
            $update->execute(array_merge(array($adjusted), $row['values'], $key));
        }
        $db->commit();
    } catch (Exception $error) {
        $db->rollBack();
        throw $error;
    }
}

function afterlabor_preset_trends()
{
    $presets = array('drift', 'rush', 'compact');
    $directory = getenv('AFTERLABOR_TRENDS_DIRECTORY');
    if (!$directory) {
        $root = isset($_SERVER['DOCUMENT_ROOT']) ? realpath($_SERVER['DOCUMENT_ROOT']) : false;
        if (!$root || dirname($root) === $root) return trends_reply(503, array('error' => 'Trend storage is unavailable'));
        $directory = dirname($root) . '/.config/afterlabor/trends';
    }
    if (!class_exists('PDO') || !in_array('sqlite', PDO::getAvailableDrivers(), true)) {
        return trends_reply(503, array('error' => 'Trend storage is unavailable'));
    }
    if ($_SERVER['REQUEST_METHOD'] === 'GET') {
        $version = isset($_GET['version']) ? $_GET['version'] : (string) TRENDS_VERSION;
        if (!in_array($version, array('2', (string) TRENDS_HOSTILE_FREQUENCY_VERSION, (string) TRENDS_VERSION), true)) {
            return trends_reply(400, array('error' => 'Unknown trend version'));
        }
        try {
            $scenarios = trends_summarize(trends_open($directory), $presets, (int) $version);
            return trends_reply(200, array('intervalYears' => TRENDS_INTERVAL, 'scenarios' => $scenarios));
        } catch (Exception $error) {
            return trends_reply(503, array('error' => 'Trend storage is unavailable'));
        }
    }
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        header('Allow: GET, POST');
        return trends_reply(405, array('error' => 'GET or POST required'));
    }
    if (empty($_SERVER['HTTP_X_AFTERLABOR']) || $_SERVER['HTTP_X_AFTERLABOR'] !== 'preset-trends-v1'
        || empty($_SERVER['CONTENT_TYPE']) || strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'])[0])) !== 'application/json') {
        return trends_reply(415, array('error' => 'Simulation JSON required'));
    }
    $body = file_get_contents('php://input', false, null, 0, 4097);
    if ($body === false || strlen($body) > 4096) return trends_reply(413, array('error' => 'Snapshot too large'));
    $row = json_decode($body, true);
    if (!trends_valid($row, $presets)) return trends_reply(400, array('error' => 'Invalid preset snapshot'));
    try {
        trends_save(trends_open($directory), $row);
    } catch (Exception $error) {
        return trends_reply(503, array('error' => 'Trend storage is unavailable'));
    }
    return trends_reply(201, array('saved' => true));
}

if (PHP_SAPI !== 'cli') afterlabor_preset_trends();
