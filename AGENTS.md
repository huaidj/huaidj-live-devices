# HuaiDJ / Codex PR 审查指南

## Code Review Rules

### Findings / 审查反馈

- 仅报告本次变更新引入、能明确说明影响的高优先级问题。用中文指出变更位置、触发条件、实际后果和最小修复或验证方法。保留原始代码标识符。
- Focus on actionable P0/P1 regressions. Avoid style-only findings, duplicate reports and speculative failures. Identify unverified host behavior explicitly. Never claim a test ran without evidence.

### Max for Live / 设备与工程安全

- Trace Live API targets across track changes, deletions, reordering and reload. Flag writes to stale IDs, unintended clip edits, lost user mappings or mutations from read-only preview paths.
- Check observer and task cleanup on reinitialization and device removal. Look for duplicate notifications, feedback loops, callbacks into deleted objects and collisions between device instances.
- Compare Max patch wiring, inlet and outlet order, message selectors, parameter identity and saved-state compatibility with the corresponding JavaScript modules. Check relative dependencies for portability.
- For LoopWeaver changes, check beat/time conversion, clip boundaries and recovery after partial failure. For LOW design changes, check the recipe against its validator.
- Use the affected preview's documented Node tests or Python validator as evidence. Keep simulated Live API results separate from actual Live checks. Flag unsupported host acceptance claims in SOURCE_MANIFEST.json.
