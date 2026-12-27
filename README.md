# 产品配置与设备档案系统

面向过滤机、智能过滤机和泵浦的 PC 工作台。按订单行确认本次图版与实装，按批次记录实测结果，按设备码追溯出厂配件。再次订购相同型号时，可以直接参考历史订单，也可以选择已批准的基线。

[立项图解与两周迁移计划](docs/手册/00-立项说明.md)　·　**[业务与开发手册](docs/手册/README.md)**　·　[订单流程](docs/手册/02-订单与出厂流程.md)　·　[领域关系图](docs/手册/03-领域模型与版本.md)　·　[试用验收](docs/手册/05-权限与业务验收.md)　·　[换机与开发](docs/手册/06-开发与多机协作.md)

## Windows x64 快速启动

准备 Git、Node.js 24、pnpm 11.21.0 和有权访问本仓库的 SSH 账号。已在项目根目录时从安装依赖开始。

```powershell
git clone git@github.com:lixiname/equipment-archive.git
Set-Location equipment-archive
pnpm install --frozen-lockfile
pnpm demo
```

打开[本地工作台](http://127.0.0.1:3200/)。首次启动会构建应用、初始化本机 PostgreSQL 17 并写入演示样本。右上角「本地演示」可切换岗位。当前为本地试用版，样本仅供验证流程。

| 第一次使用 | 可验证的场景 |
| --- | --- |
| [订单总览](http://127.0.0.1:3200/#/orders) | MSK-P581 十台分两批，一批已测、一批待测。研发缺图可独立补充 |
| [类别配置](http://127.0.0.1:3200/#/library/categories) | 查看三类独立配置单。发布新规则后，历史订单按受理版读取 |
| [设备全景查询](http://127.0.0.1:3200/#/devices) | 销售从订单和型号找授权资料，售后从设备码查实装配件 |

**换机时**，Git 带走代码、迁移、演示样本生成逻辑和手册。实际录入的订单、配置修改、附件和账号留在各自数据库。详见[多机协作与数据边界](docs/手册/06-开发与多机协作.md)。

## 工程与验证

Vue 3、Pinia、Element Plus 和 NestJS 使用同一 pnpm 工作区。构建版由 API 同源提供页面及接口。后端通过 Drizzle 事务访问 PostgreSQL，接口类型由 Zod 定义生成。

本地演示数据库运行时可执行以下命令。

- `pnpm contracts` 由接口定义生成 JSON 和 TypeScript 契约。[接口浏览页](http://127.0.0.1:3200/api/swagger/)可查看当前服务定义。
- `pnpm check` 校验契约一致性、前后端类型、Vitest 与 Supertest 集成测试和生产构建。
- `pnpm test:ui` 在构建后运行 Chrome 或 Edge 无头验收，可用 `BROWSER_PATH` 指定浏览器路径。截图保存在 `.local/qa`。
- 数据库测试要求 `DEMO_MODE=1` 和本机数据库。每次创建独立的随机测试 schema，完成后只清理自己创建的 schema，保留工作台数据。
