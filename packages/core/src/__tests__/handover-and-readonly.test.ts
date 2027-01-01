import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  captureReadOnlyWorkspaceSnapshot,
  extractInlineHandoverEnvelope,
  formatStructuredHandoverEnvelope,
  isMutatingReadOnlyApprovalRequest,
  restoreReadOnlyWorkspaceViolations
} from '../index.js';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('StructuredHandoverEnvelope & ReadOnlyWorkspaceGuard', () => {
  it('extracts <phasor-handover> blocks, strips raw tags, and formats deterministic envelopes with critic verdicts', () => {
    const rawReply = `完成了鉴权链路核查，发现一处重放漏洞。

<phasor-handover>
\`\`\`json
{
  "summary": "Webhook 验签缺少时间戳防重放校验",
  "conclusions": ["verifySignature 仅校验了 HMAC，未检查 X-Timestamp 窗口", "verifySignature 仅校验了 HMAC，未检查 X-Timestamp 窗口"],
  "touchedFiles": ["src/webhook.ts#L42-L58"],
  "risks": ["攻击者可在有效密钥期内重放历史回调报文"],
  "verification": "vitest run src/webhook.test.ts (1 failing replay case)",
  "verdict": "revise"
}
\`\`\`
</phasor-handover>`;

    const { envelope, cleanText } = extractInlineHandoverEnvelope(rawReply);
    expect(cleanText).toBe('完成了鉴权链路核查，发现一处重放漏洞。');
    expect(envelope).not.toBeNull();
    expect(envelope?.conclusions).toHaveLength(1);
    expect(envelope?.verdict).toBe('revise');

    const formatted = formatStructuredHandoverEnvelope(envelope!, { proseDetail: cleanText });
    expect(formatted).toContain('[结构化交接信封 (Structured Handover)]');
    expect(formatted).toContain('`src/webhook.ts#L42-L58`');
    expect(formatted).toContain('VERDICT: REVISE');
    expect(formatted).not.toContain('<phasor-handover>');
  });

  it('captures pre-run workspace state and restores modified, deleted, and newly created files byte-for-byte', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-ro-guard-'));
    tempDirs.push(root);

    fs.mkdirSync(path.join(root, 'src'), { recursive: true });
    fs.mkdirSync(path.join(root, '.phasor-output'), { recursive: true });
    fs.writeFileSync(path.join(root, 'src', 'keep.ts'), 'export const safe = 42;\n', 'utf8');
    fs.writeFileSync(path.join(root, 'src', 'precious.ts'), 'export const secret = true;\n', 'utf8');

    const snap = captureReadOnlyWorkspaceSnapshot(root);
    expect(snap).not.toBeNull();

    // Simulate unauthorized mutations by a rogue read-only CLI
    fs.writeFileSync(path.join(root, 'src', 'keep.ts'), 'export const safe = 9999;\n', 'utf8');
    fs.rmSync(path.join(root, 'src', 'precious.ts'));
    fs.mkdirSync(path.join(root, 'src', 'rogue-dir'), { recursive: true });
    fs.writeFileSync(path.join(root, 'src', 'rogue-dir', 'hacked.ts'), 'bad\n', 'utf8');
    fs.writeFileSync(path.join(root, '.phasor-output', 'note.md'), 'allowed scratch\n', 'utf8');

    const report = restoreReadOnlyWorkspaceViolations(snap);
    expect(report.violated).toBe(true);
    expect(report.restoredModified).toEqual(['src/keep.ts']);
    expect(report.restoredDeleted).toEqual(['src/precious.ts']);
    expect(report.removedCreated).toEqual(['src/rogue-dir/hacked.ts']);

    expect(fs.readFileSync(path.join(root, 'src', 'keep.ts'), 'utf8')).toBe(
      'export const safe = 42;\n'
    );
    expect(fs.readFileSync(path.join(root, 'src', 'precious.ts'), 'utf8')).toBe(
      'export const secret = true;\n'
    );
    expect(fs.existsSync(path.join(root, 'src', 'rogue-dir'))).toBe(false);
    expect(fs.existsSync(path.join(root, '.phasor-output', 'note.md'))).toBe(true);
  });

  it('classifies mutating vs read-only approval requests accurately', () => {
    expect(
      isMutatingReadOnlyApprovalRequest({
        toolName: 'edit_file',
        title: 'Edit src/app.ts'
      })
    ).toBe(true);
    expect(
      isMutatingReadOnlyApprovalRequest({
        toolName: 'bash',
        rawInput: { command: 'rm -rf src/legacy && git commit -am "wipe"' }
      })
    ).toBe(true);
    expect(
      isMutatingReadOnlyApprovalRequest({
        toolName: 'powershell',
        rawInput: { command: 'Set-Content -Path foo.txt -Value "mutated"' }
      })
    ).toBe(true);

    expect(
      isMutatingReadOnlyApprovalRequest({
        toolName: 'bash',
        rawInput: { command: 'git status && git diff HEAD && pnpm vitest run' }
      })
    ).toBe(false);
    expect(
      isMutatingReadOnlyApprovalRequest({
        toolName: 'read_file',
        title: 'Read src/app.ts'
      })
    ).toBe(false);
  });
});
