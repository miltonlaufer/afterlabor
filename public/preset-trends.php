<?php
// Compatible with the legacy PHP host. Store snapshots outside the document root.
const TRENDS_VERSION = 2;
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
        || !in_array($row['version'], array(1, TRENDS_VERSION), true) || !in_array($row['preset'], $presets, true)
        || !is_string($row['run']) || !preg_match('/^[a-f0-9]{32}$/D', $row['run'])
        || !is_int($row['year']) || $row['year'] < TRENDS_INTERVAL || $row['year'] > 200 || $row['year'] % TRENDS_INTERVAL !== 0
        || !is_bool($row['adjusted']) || !is_array($row['values']) || array_keys($row['values']) !== range(0, TRENDS_METRICS - 1)) return false;
    for ($i = 0; $i < TRENDS_METRICS; $i++) {
        if (!isset($row['values'][$i])) return false;
        $value = $row['values'][$i];
        if ((!is_int($value) && !is_float($value)) || !is_finite($value) || abs($value) > ($i === 26 ? 100000000000 : 50)) return false;
    }
    return true;
}

function trends_summarize($file, $preset, $presets)
{
    if (!is_file($file)) return array();
    $stream = @fopen($file, 'rb');
    if (!$stream) return null;
    if (!flock($stream, LOCK_SH)) {
        fclose($stream);
        return null;
    }
    $years = array();
    while (($line = fgets($stream, 4097)) !== false) {
        $row = json_decode($line, true);
        if (!trends_valid($row, $presets) || $row['preset'] !== $preset || $row['version'] !== TRENDS_VERSION) continue;
        $year = $row['year'];
        if (!isset($years[$year])) {
            $years[$year] = array('runs' => array(), 'adjusted' => 0, 'sums' => array_fill(0, TRENDS_METRICS, 0));
        }
        $sample =& $years[$year];
        if (isset($sample['runs'][$row['run']])) continue;
        $sample['runs'][$row['run']] = true;
        if ($row['adjusted']) $sample['adjusted']++;
        for ($i = 0; $i < TRENDS_METRICS; $i++) $sample['sums'][$i] += $row['values'][$i];
    }
    unset($sample);
    fclose($stream);
    ksort($years, SORT_NUMERIC);
    $result = array();
    foreach ($years as $year => $sample) {
        $count = count($sample['runs']);
        $result[] = array('year' => $year, 'samples' => $count, 'adjustedSamples' => $sample['adjusted'],
            'values' => array_map(function ($sum) use ($count) { return $sum / $count; }, $sample['sums']));
    }
    return $result;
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
    $prefix = rtrim($directory, '/') . '/v';
    if ($_SERVER['REQUEST_METHOD'] === 'GET') {
        $scenarios = array();
        foreach ($presets as $preset) {
            $scenarios[$preset] = trends_summarize($prefix . TRENDS_VERSION . '-' . $preset . '.jsonl', $preset, $presets);
            if ($scenarios[$preset] === null) return trends_reply(503, array('error' => 'Trend storage is unavailable'));
        }
        return trends_reply(200, array('intervalYears' => TRENDS_INTERVAL, 'scenarios' => $scenarios));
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
    $record = array('version' => $row['version'], 'preset' => $row['preset'], 'run' => $row['run'],
        'year' => $row['year'], 'adjusted' => $row['adjusted'], 'values' => array_values($row['values']));
    if (!is_dir($directory) && !@mkdir($directory, 0700, true) && !is_dir($directory)) {
        return trends_reply(503, array('error' => 'Trend storage is unavailable'));
    }
    $file = $prefix . $record['version'] . '-' . $record['preset'] . '.jsonl';
    $mask = umask(0077);
    $line = json_encode($record) . "\n";
    $written = @file_put_contents($file, $line, FILE_APPEND | LOCK_EX);
    umask($mask);
    if ($written !== strlen($line)) return trends_reply(503, array('error' => 'Trend storage is unavailable'));
    return trends_reply(201, array('saved' => true));
}

if (PHP_SAPI !== 'cli') afterlabor_preset_trends();
