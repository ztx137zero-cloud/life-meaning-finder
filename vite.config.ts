import { defineConfig, loadEnv } from "vite";
import uni from "@dcloudio/vite-plugin-uni";

// H5 部署：默认相对路径 ./，可用 VITE_BASE / UNI_H5_BASE 覆盖（如 /life/ 或 ./）
// 推荐 hash 路由（manifest.json h5.router.mode=hash）+ ./，可挂任意子路径
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const base =
    env.VITE_BASE ||
    env.UNI_H5_BASE ||
    process.env.VITE_BASE ||
    process.env.UNI_H5_BASE ||
    "./";
  return {
    base,
    plugins: [uni()],
    server: {
      // 本地联调：H5 dev 下 /lms/api/* → 本机 AI 代理服务（app/server，默认 8787）
      proxy: {
        "/lms/api": {
          target: env.LMS_DEV_PROXY || process.env.LMS_DEV_PROXY || "http://localhost:8787",
          changeOrigin: true,
        },
      },
    },
  };
});
