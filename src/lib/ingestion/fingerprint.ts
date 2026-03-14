// src/lib/ingestion/fingerprint.ts
// Compute a stable fingerprint for error grouping.
// Same error type at same location → same fingerprint across deploys.
import crypto from 'crypto'
import type { StackFrame } from '@/types'

export function computeFingerprint(
  message: string,
  frames: StackFrame[]
): string {
  // Strategy:
  // 1. Strip dynamic values from message (IDs, numbers, UUIDs)
  // 2. Use top 3 in-app frames (file + fn, no line — survives minification changes)
  // 3. Hash the result

  const normalised = normaliseMessage(message)
  const frameKey = frames
    .filter(f => f.in_app)
    .slice(0, 3)
    .map(f => `${stripPath(f.file)}:${f.fn ?? 'anonymous'}`)
    .join('|')

  const raw = frameKey ? `${normalised}|${frameKey}` : normalised

  return crypto.createHash('sha256').update(raw).digest('hex').slice(0, 32)
}

function normaliseMessage(msg: string): string {
  return msg
    // UUIDs
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '<uuid>')
    // Hex IDs
    .replace(/\b[0-9a-f]{24,}\b/gi, '<id>')
    // Numbers (standalone)
    .replace(/\b\d+\b/g, '<n>')
    // File paths
    .replace(/\/[a-z0-9/_.-]+\.(ts|js|tsx|jsx)/gi, '<file>')
    .trim()
}

function stripPath(file: string): string {
  // Keep only last 2 path segments: /app/api/route.ts → api/route.ts
  const parts = file.replace(/\\/g, '/').split('/')
  return parts.slice(-2).join('/')
}
