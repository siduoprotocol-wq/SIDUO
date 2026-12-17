# 本地商城演示

仅使用两个模拟会员、一个模拟管理员和两件测试商品。监听 127.0.0.1 的随机端口，数据库在内存中，关闭即清空。绝不能用此身份切换机制公开部署。未接真实会员账户、支付、配送或 SO。

Node 24，本地安装固定测试依赖 `npm install --no-save --ignore-scripts @electric-sql/pglite@0.3.14`，再运行 `node prototypes/member-shop/server.mjs`。打开终端给出的本地链接。测试：`node --test tests/member-shop-preview.test.mjs`。

正式前需要把演示身份换成由服务端验证的钱包登录与写操作签名；部署到隔离测试项目后用真实钱包走完整链路。不向正式数据库执行 SQL 草稿。
