# Cubeast 复原回放

一个使用 Vite、TypeScript 和 cubing.js 制作的本地演示项目。它会读取 Cubeast 复原数据，并按照记录中的真实时间戳播放 3D 魔方动画。

## 功能

- 默认加载并显示最新一条复原记录及其 ID
- 支持输入 solve ID 加载指定记录
- 真实时间轴播放、暂停、前后步和双向拖动
- 0.25×、0.5×、1×、2×、4× 倍速
- 阶段跳转和局部转动序列滚动高亮
- 保留 `R2'`、`B2'` 等转动方向

## 本地运行

1. 安装依赖：

   ```bash
   npm install
   ```

2. 在 `src/config.local.ts` 中填写 Cubeast 邮箱和密码：

   ```ts
   export const CUBEAST_CONFIG = {
     email: "your-email@example.com",
     password: "your-password",
   };
   ```

3. 启动开发服务器：

   ```bash
   npm run dev
   ```

账号和 JWT 仅用于本地请求，不会写入浏览器存储；`src/config.local.ts` 已加入 `.gitignore`。

## 验证

```bash
npm test
npm run build
```

详细设计与实现约束见 [docs/IMPLEMENTATION_PLAN.md](docs/IMPLEMENTATION_PLAN.md)。
