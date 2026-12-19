<?php
// This endpoint also runs on the site's PHP 5.6 Docker image.
function afterlabor_reply($status, $value)
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($value);
}

function afterlabor_number($value, $low, $high)
{
    return (is_int($value) || is_float($value)) && is_finite($value) && $value >= $low && $value <= $high;
}

function afterlabor_snapshot($data, $labels, $outcomes)
{
    if (!is_array($data) || !isset($data['year'], $data['equity'], $data['values'], $data['previous'], $data['weights'])
        || !is_int($data['year']) || $data['year'] < 1 || $data['year'] > 200 || !is_bool($data['equity'])) {
        return null;
    }
    $snapshot = array('year' => $data['year'], 'sovereign_equity' => $data['equity']);
    foreach (array('values', 'previous') as $field) {
        if (!is_array($data[$field]) || count($data[$field]) !== count($labels)) {
            return null;
        }
        foreach ($labels as $index => $label) {
            $limit = $label === 'cumulative_deaths_delta' ? 100000000000 : 50;
            if (!isset($data[$field][$index]) || !afterlabor_number($data[$field][$index], -$limit, $limit)) {
                return null;
            }
            $snapshot[$field][$label] = $data[$field][$index];
        }
    }
    if (!is_array($data['weights']) || count($data['weights']) !== count($outcomes)) {
        return null;
    }
    foreach ($outcomes as $id) {
        if (!isset($data['weights'][$id]) || !afterlabor_number($data['weights'][$id], 0, 2)) {
            return null;
        }
        $snapshot['current_weights'][$labels[$id]] = $data['weights'][$id];
    }
    return $snapshot;
}

function afterlabor_changes($response, $outcomes, $labels)
{
    if (!is_array($response) || !isset($response['status'], $response['output']) ||
        $response['status'] !== 'completed' || !is_array($response['output'])) {
        return null;
    }
    foreach ($response['output'] as $item) {
        if (!isset($item['type'], $item['content']) || $item['type'] !== 'message' || !is_array($item['content'])) {
            continue;
        }
        foreach ($item['content'] as $part) {
            if (!isset($part['type'], $part['text']) || $part['type'] !== 'output_text') {
                continue;
            }
            return afterlabor_decode_changes($part['text'], $outcomes, $labels);
        }
    }
    return null;
}

function afterlabor_decode_changes($text, $outcomes, $labels)
{
    $adjustments = json_decode($text, true);
    if (!is_array($adjustments) || count($adjustments) !== count($outcomes)) {
        return null;
    }
    $changes = array();
    foreach ($outcomes as $id) {
        $label = $labels[$id];
        if (!isset($adjustments[$label]) || !is_int($adjustments[$label])
            || $adjustments[$label] < -10 || $adjustments[$label] > 10) {
            return null;
        }
        $changes[$id] = $adjustments[$label];
    }
    return $changes;
}

function afterlabor_request($url, $payload = null, $key = '', $timeout = 42)
{
    $curl = curl_init($url);
    curl_setopt_array($curl, array(
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 3,
        CURLOPT_TIMEOUT => $timeout,
    ));
    if ($payload !== null) {
        $headers = array('Content-Type: application/json');
        if ($key !== '') $headers[] = 'Authorization: Bearer ' . $key;
        curl_setopt_array($curl, array(
            CURLOPT_POST => true,
            CURLOPT_POSTFIELDS => json_encode($payload),
            CURLOPT_HTTPHEADER => $headers,
        ));
    }
    $response = curl_exec($curl);
    $status = curl_getinfo($curl, CURLINFO_HTTP_CODE);
    curl_close($curl);
    return $status === 200 && is_string($response) ? json_decode($response, true) : null;
}

function afterlabor_openai_key()
{
    $key = getenv('AFTERLABOR_OPENAI_API_KEY');
    if ($key) return $key;

    $documentRoot = isset($_SERVER['DOCUMENT_ROOT']) ? realpath($_SERVER['DOCUMENT_ROOT']) : false;
    if (!$documentRoot || dirname($documentRoot) === $documentRoot) return '';
    $file = dirname($documentRoot) . '/.config/afterlabor/openai-api-key';
    if (!is_readable($file) || !is_file($file)) return '';
    $stored = file_get_contents($file, false, null, 0, 4096);
    return is_string($stored) && preg_match('/^sk-[A-Za-z0-9_-]+$/D', trim($stored)) ? trim($stored) : '';
}

function afterlabor_adapt_weights()
{
    $key = afterlabor_openai_key();
    $ollama = rtrim((string) getenv('AFTERLABOR_OLLAMA_URL'), '/');
    $local = !$key && $ollama !== '';
    $model = $local ? (getenv('AFTERLABOR_OLLAMA_MODEL') ?: 'qwen2.5:0.5b')
        : (getenv('AFTERLABOR_OPENAI_MODEL') ?: 'gpt-6-luna');
    $hasCurl = function_exists('curl_init');
    $configured = $hasCurl && ($key || $local);
    if ($_SERVER['REQUEST_METHOD'] === 'GET') {
        if ($configured && $local) {
            $available = afterlabor_request($ollama . '/api/tags', null, '', 4);
            $configured = false;
            if (isset($available['models']) && is_array($available['models'])) {
                foreach ($available['models'] as $entry) {
                    if (isset($entry['name']) && $entry['name'] === $model) $configured = true;
                }
            }
        }
        $status = array(
            'configured' => $configured, 'provider' => $local ? 'Ollama' : 'OpenAI', 'model' => $model,
        );
        if (!$configured) {
            $status['reason'] = !$hasCurl ? 'php_curl_unavailable'
                : ($local ? 'ollama_model_unavailable' : 'provider_not_configured');
        }
        return afterlabor_reply(200, $status);
    }
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        header('Allow: GET, POST');
        return afterlabor_reply(405, array('error' => 'GET or POST required'));
    }
    if (!isset($_SERVER['HTTP_X_AFTERLABOR']) || $_SERVER['HTTP_X_AFTERLABOR'] !== 'weights-v1'
        || !isset($_SERVER['CONTENT_TYPE']) || strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'])[0])) !== 'application/json') {
        return afterlabor_reply(415, array('error' => 'Simulation JSON required'));
    }

    $labels = array(
        'ai_penetration', 'blue_collar_loss', 'white_collar_loss', 'gdp_impact', 'cyber_incidents',
        'terrorism', 'biothreats', 'education', 'mental_health', 'physical_health', 'hostile_ai',
        'capital_concentration', 'grassroots_mobilization', 'armed_conflict', 'nuclear_escalation',
        'fund_reserves', 'public_equity_stake', 'dividends', 'commons_spending', 'militia', 'demand',
        'poverty_share_change', 'severe_food_insecurity_share_change', 'life_expectancy_change_years', 'bottom40_income_share',
        'famine_conditions_share_change', 'cumulative_deaths_delta', 'deaths_share_of_starting_population',
    );
    $outcomes = array(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 19, 21, 22, 23, 24, 25, 26);
    $raw = file_get_contents('php://input', false, null, 0, 8193);
    if ($raw === false || strlen($raw) > 8192) {
        return afterlabor_reply(413, array('error' => 'Snapshot too large'));
    }
    $data = json_decode($raw, true);
    if (isset($data['values']) && is_array($data['values'])) {
        $width = count($data['values']);
        if ($width === 21 || $width === 23) {
            $labels[21] = 'poverty_pressure';
            $labels[22] = 'famine_pressure';
        }
        // Tabs running an earlier build may finish using their previous snapshot format.
        if (in_array($width, array(21, 23, 25, 27), true)) {
            $labels = array_slice($labels, 0, $width);
            $outcomes = array_slice($outcomes, 0, $width - 6);
        }
    }
    $snapshot = afterlabor_snapshot($data, $labels, $outcomes);
    if ($snapshot === null) {
        return afterlabor_reply(400, array('error' => 'Invalid simulation snapshot'));
    }

    if (!$configured) {
        return afterlabor_reply(503, array('error' => $hasCurl ? 'No AI review provider is configured.'
            : 'The PHP cURL extension is unavailable.'));
    }

    $properties = array();
    foreach ($outcomes as $id) {
        $properties[$labels[$id]] = array('type' => 'integer');
        if ($local) $properties[$labels[$id]]['enum'] = range(-10, 10);
    }
    $instructions = 'You are tuning numerical outcome sensitivities for Afterlabor, a fictional world simulation. '
        . 'Use only the supplied global simulated snapshot, previous-year snapshot, and current weights. '
        . 'Life expectancy change is in years. Population and income shares use fractions. Deaths are cumulative people relative to the no-AI scenario. '
        . 'Every answer field is a proposed signed integer adjustment from -10 to 10, measured as a percent of that weight at the start of the run. '
        . 'Set most fields to zero. Adjust at most three weights with a clear change in direction and prefer adjustments of 1 to 5 points. '
        . 'Use zero for weights already at zero. Treat security and conflict fields only as abstract fictional indices. '
        . 'Return only the specified numbers.';
    $schema = array('type' => 'object', 'properties' => $properties,
        'required' => array_keys($properties), 'additionalProperties' => false);
    if ($local) {
        $response = afterlabor_request($ollama . '/api/chat', array(
            'model' => $model, 'stream' => false, 'format' => $schema,
            'messages' => array(
                array('role' => 'system', 'content' => $instructions),
                array('role' => 'user', 'content' => json_encode($snapshot)),
            ),
            'options' => array('temperature' => 0.1, 'num_predict' => 500, 'num_ctx' => 2048, 'num_gpu' => 0, 'num_thread' => 4),
        ));
        if ($response === null) {
            return afterlabor_reply(503, array('error' => 'Ollama did not complete the review. The current weights were kept.'));
        }
        $changes = isset($response['message']['content'])
            ? afterlabor_decode_changes($response['message']['content'], $outcomes, $labels) : null;
    } else {
        $payload = array(
            'model' => $model,
            'store' => false,
            'max_output_tokens' => 500,
            'instructions' => $instructions,
            'input' => json_encode($snapshot),
            'text' => array('format' => array(
                'type' => 'json_schema',
                'name' => 'afterlabor_annual_adjustments',
                'strict' => true,
                'schema' => $schema,
            )),
        );
        if (strpos($model, 'gpt-6-luna') === 0) $payload['reasoning'] = array('effort' => 'none');
        $response = afterlabor_request('https://api.openai.com/v1/responses', $payload, $key);
        $changes = afterlabor_changes($response, $outcomes, $labels);
    }
    if ($changes === null) {
        return afterlabor_reply(502, array('error' => 'AI adjustment unavailable'));
    }
    return afterlabor_reply(200, array('changes' => $changes, 'model' => $model));
}

if (PHP_SAPI !== 'cli') {
    afterlabor_adapt_weights();
}
