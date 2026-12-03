'use strict';
const { badRequest } = require('../utils/http');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_RE = /^[6-9]\d{9}$/; // Indian mobile number
const PINCODE_RE = /^[1-9]\d{5}$/;

/**
 * Validates `input` against a schema. Rule options:
 *   type: string | email | phone | pincode | int | number | boolean
 *   required, min, max (length for strings, value for numbers), pattern, enum, default, label, trim
 */
function check(schema, input = {}) {
  const values = {};
  const fields = {};

  for (const [key, rule] of Object.entries(schema)) {
    const label = rule.label || key;
    let v = input[key];
    if (typeof v === 'string' && rule.trim !== false) v = v.trim();

    if (v === undefined || v === null || v === '') {
      if (rule.required) fields[key] = `${label} is required.`;
      else if (rule.default !== undefined) values[key] = rule.default;
      continue;
    }

    switch (rule.type || 'string') {
      case 'string': {
        if (typeof v !== 'string') { fields[key] = `${label} must be text.`; break; }
        if (rule.min && v.length < rule.min) { fields[key] = `${label} must be at least ${rule.min} characters.`; break; }
        if (rule.max && v.length > rule.max) { fields[key] = `${label} must be at most ${rule.max} characters.`; break; }
        if (rule.pattern && !rule.pattern.test(v)) { fields[key] = rule.message || `${label} is not valid.`; break; }
        if (rule.enum && !rule.enum.includes(v)) { fields[key] = `${label} must be one of: ${rule.enum.join(', ')}.`; break; }
        values[key] = v;
        break;
      }
      case 'email':
        if (typeof v !== 'string' || v.length > 120 || !EMAIL_RE.test(v)) fields[key] = 'Enter a valid email address.';
        else values[key] = v.toLowerCase();
        break;
      case 'phone': {
        const digits = String(v).replace(/[\s-]/g, '').replace(/^(\+91|91|0)(?=\d{10}$)/, '');
        if (!PHONE_RE.test(digits)) fields[key] = 'Enter a valid 10-digit mobile number.';
        else values[key] = digits;
        break;
      }
      case 'pincode':
        if (!PINCODE_RE.test(String(v))) fields[key] = 'Enter a valid 6-digit pincode.';
        else values[key] = String(v);
        break;
      case 'int':
      case 'number': {
        const n = typeof v === 'number' ? v : Number(v);
        if (!Number.isFinite(n)) { fields[key] = `${label} must be a number.`; break; }
        if (rule.type === 'int' && !Number.isInteger(n)) { fields[key] = `${label} must be a whole number.`; break; }
        if (rule.min !== undefined && n < rule.min) { fields[key] = `${label} must be at least ${rule.min}.`; break; }
        if (rule.max !== undefined && n > rule.max) { fields[key] = `${label} must be at most ${rule.max}.`; break; }
        values[key] = n;
        break;
      }
      case 'boolean':
        if (v === true || v === 'true' || v === 1 || v === '1') values[key] = true;
        else if (v === false || v === 'false' || v === 0 || v === '0') values[key] = false;
        else fields[key] = `${label} must be true or false.`;
        break;
      default:
        throw new Error(`Unknown rule type: ${rule.type}`);
    }
  }
  return { values, fields, ok: Object.keys(fields).length === 0 };
}

/** Express middleware: validates req[source] and stores the clean result in req.valid. */
function validate(schema, source = 'body') {
  return (req, _res, next) => {
    const result = check(schema, req[source]);
    if (!result.ok) return next(badRequest('Please correct the highlighted fields.', result.fields));
    req.valid = result.values;
    next();
  };
}

const passwordRule = {
  type: 'string', required: true, min: 8, max: 72, label: 'Password', trim: false,
  pattern: /^(?=.*[A-Za-z])(?=.*\d).+$/,
  message: 'Password must contain at least one letter and one number.',
};

module.exports = { check, validate, passwordRule };
