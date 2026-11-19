import { useEffect, useState } from 'react';
import type { JsonSchema } from './api';

type Value = unknown;

const isColor = (s: JsonSchema) => s.pattern?.includes('[0-9a-fA-F]{6}');

/** Comma separated string list; keeps its own text while typing and commits on blur. */
function ListInput({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const joined = value.join(', ');
  const [text, setText] = useState(joined);
  useEffect(() => setText(joined), [joined]);
  return (
    <input
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => onChange(text.split(',').map((s) => s.trim()).filter(Boolean))}
    />
  );
}

function Field({ name, schema, value, onChange }: { name: string; schema: JsonSchema; value: Value; onChange: (v: Value) => void }) {
  const label = schema.description ?? name;

  if (schema.type === 'object' && schema.properties) {
    const obj = (value ?? {}) as Record<string, Value>;
    return (
      <fieldset>
        <legend>{label}</legend>
        {Object.entries(schema.properties).map(([key, sub]) => (
          <Field key={key} name={key} schema={sub} value={obj[key]} onChange={(v) => onChange({ ...obj, [key]: v })} />
        ))}
      </fieldset>
    );
  }

  let input;
  if (schema.enum) {
    const numeric = typeof schema.enum[0] === 'number';
    input = (
      <select value={String(value ?? '')} onChange={(e) => onChange(numeric ? Number(e.target.value) : e.target.value)}>
        {schema.enum.map((o) => (
          <option key={String(o)} value={String(o)}>
            {String(o)}
          </option>
        ))}
      </select>
    );
  } else if (schema.type === 'boolean') {
    input = <input type="checkbox" checked={Boolean(value)} onChange={(e) => onChange(e.target.checked)} />;
  } else if (schema.type === 'number' || schema.type === 'integer') {
    input = (
      <input
        type="number"
        value={value === undefined || value === null ? '' : String(value)}
        min={schema.minimum}
        max={schema.maximum}
        step={schema.type === 'integer' ? 1 : 'any'}
        onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))}
      />
    );
  } else if (schema.type === 'array' && schema.items?.type === 'string') {
    input = <ListInput value={Array.isArray(value) ? (value as string[]) : []} onChange={onChange} />;
  } else if (schema.type === 'string' && isColor(schema)) {
    input = (
      <span className="row">
        <input type="color" value={String(value ?? '#ffffff')} onChange={(e) => onChange(e.target.value)} />
        <input value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} style={{ width: 110 }} />
      </span>
    );
  } else if (schema.type === 'string') {
    input = <input value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} />;
  } else {
    input = (
      <textarea
        defaultValue={JSON.stringify(value ?? null)}
        onBlur={(e) => {
          try {
            onChange(JSON.parse(e.target.value));
          } catch {
            // invalid JSON: keep the previous value
          }
        }}
      />
    );
  }

  return (
    <label className="field">
      <span>{label}</span>
      {input}
    </label>
  );
}

/** Form generated from the game's configSchema (zod -> JSON Schema). */
export function ConfigForm({ schema, value, onChange }: { schema: JsonSchema; value: Value; onChange: (v: Value) => void }) {
  if (schema.type !== 'object' || !schema.properties) return <p className="muted">Bu oyunun ayarı yok.</p>;
  const obj = (value ?? {}) as Record<string, Value>;
  return (
    <div className="config-form">
      {Object.entries(schema.properties).map(([key, sub]) => (
        <Field key={key} name={key} schema={sub} value={obj[key]} onChange={(v) => onChange({ ...obj, [key]: v })} />
      ))}
    </div>
  );
}
