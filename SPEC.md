# SPEC — dsh-whale-widget

## 目标

DSH Web 界面右下角的余额 / 用量鲸鱼挂件：跟随当前会话模型，在 DeepSeek 官方余额、
CommandCode 订阅用量、Vercel Token Pass 订阅用量与 GCP 赠金池之间自动切换。

## 硬约束

1. **客户端入口必须用 `window.__ModuleLoader__.load({ id, factory })` 装载。**
   严禁在 `client.js` 里使用 ESM 的 `import` / `export` —— DSH 会按普通脚本解析，
   在第一个 `export` 处抛 `Unexpected token 'export'`。
2. **该文件会被并进 plugins 聚合包统一解析**，写错格式不只自己挂，
   而是**所有客户端插件一起不加载**。改动 `client.js` 后必须先做语法自检再重启 DSH。
3. **host 端与 client 端格式不同**：host 端是 ESM（`package.json` 的 `type: module` +
   `main`），client 端是工厂函数外壳。不要互相照抄。
4. `widget.js` 自带 `window.__dshWhaleWidget` 守卫，重复注入不得重复渲染；
   `client.js` 另用 `__dshWhaleWidgetInjected` 标记避免重复插入 `<script>`。

## 验收标准

- DSH 重启后不出现 `web boot: N entry did not activate`，且 `logs\` 无新增 crash 日志。
- 挂件正常显示，并随会话模型切换余额 / 用量数据源。
- `node --check client.js` 与 `node --check lib/index.js` 均通过。

## 边界

- 不改动 DSH 本体（`D:\DSH`）内的任何文件。
- profile 配置属 DSH 侧数据（`$DSH_HOME\profiles\<profile>\cordis.patch.yml`），
  按用户环境单独维护，不随本包分发。
- 新增 / 修改客户端插件时，一律以「DSH 内置或在跑的正常插件」的 `client.js` 为格式样板核对。
