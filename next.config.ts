import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // RFP 기준별 답변 페이지(public/rfp/index.html)를 /rfp 주소로 연다.
  async rewrites() {
    return [{ source: "/rfp", destination: "/rfp/index.html" }];
  },
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
