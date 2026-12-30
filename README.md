# Composer Comfort / 输入框舒适化

An opt-in client enhancement for DeepSeek Harness. Version `1.1.0` supports DSH `0.4.x` (`engines.dsh: ^0.4.0-rc.2`) and is tested on DSH `0.4.0-rc.2`.
Enable **Composer Comfort（输入框舒适化）** from the plugin marketplace (or install this repository with DSH's plugin command), then reload DSH if needed.

> Upgrading from DSH 0.3.x? Version `1.1.0` targets DSH 0.4.x. DSH 0.3.x users should stay on `v1.0.0`.

主要功能：

- Keeps the composer's bottom controls and the model selector on one line.
- Starts at a four-line height; drag the small grip at the top of the composer to resize it, and double-click the grip to restore the default height. The chosen height is persisted locally.
- `Alt+Enter` inserts a newline; `Enter` keeps its normal send behavior.
- Resizing is lightweight: height changes are coalesced into one `requestAnimationFrame` per display frame, the grip is styled from JS-owned custom properties instead of inherited CSS variables, and the only `MutationObserver` watches the composer root to attach/detach the grip.
- Shows only one computer-control switch in the composer. The separate Windows-MCP grant pill (`AI 控制电脑`) is hidden because it duplicates the computer-use plugin's `电脑控制` switch; the Windows-MCP bridge itself is left installed.

Disable the bundle in **Plugins** to restore the stock composer.

## Keyboard and pointer reference

| Action | Result |
| --- | --- |
| `Alt+Enter` | Inserts a line break; `Enter` still sends. |
| Drag the top grip | Changes composer height; saved locally. |
| Double-click the top grip | Restores the default height. |
| `ArrowUp` / `ArrowDown` on the focused grip | Nudges the height by one line (`Shift` = four lines). |

## 中文说明

- 底部工具控件与模型选择器保持在同一行，不换行。
- 输入框默认显示约四行；拖动输入框顶部的灰色抓手可上下调整高度，双击抓手恢复默认高度，调整结果会保存在本机。
- `Alt+Enter` 换行，`Enter` 保持原来的发送行为。
- 调整大小时每帧只同步更新一次尺寸，不在继承的 CSS 变量上逐帧重算，也不反复扫描整页 DOM。
- 输入框只保留一个电脑控制开关：隐藏 Windows-MCP 插件额外的「AI 控制电脑」胶囊，保留电脑控制插件功能完整的「电脑控制」开关；Windows-MCP 桥接本身继续安装、不做改动。

## Notes

- This bundle is client-side only; the host entry (`index.js`) registers the client bundle and has no server-side behaviour.
- The layout hooks are scoped to the composer's stable `data-composer-card`, `data-input-scroll` and `data-composer-input` attributes plus CSS-module suffixes, so they are resilient to class-name hashes.
- `Alt+Enter` handling skips IME composition, `AltGr`, and already-handled events.
