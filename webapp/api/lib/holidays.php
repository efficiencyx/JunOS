<?php

// webapp/holidays.json, the file the browser picks the active holiday
// from. the browser sends the id + its own MM-DD, no clock read here
function holiday_registry(): array {
    static $registry = null;
    return $registry ??= json_decode((string)@file_get_contents(__DIR__ . '/../../holidays.json'), true) ?: [];
}

function holiday_get(string $id): ?array {
    return $id !== '' ? (holiday_registry()[$id] ?? null) : null;
}

function holiday_outing(string $id): string {
    return (string)(holiday_get($id)['outing'] ?? '');
}

function holiday_words(): string {
    return implode('|', array_filter(array_map(fn($h) => (string)($h['words'] ?? ''), holiday_registry())));
}
