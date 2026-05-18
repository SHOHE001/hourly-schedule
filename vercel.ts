// Vercel デプロイ設定メモ
//   - Runtime: Node.js 24 (vercel.json の `functions` で `runtime: "nodejs24.x"` を指定可)
//   - Fluid Compute: プロジェクト設定 → Functions → Fluid Compute を ON
//   - Edge ではなく Node にする理由: Auth.js v5 の Google Provider と GCal API 呼び出しが
//     Node ランタイムで安定するため
//
// このファイルはドキュメント目的で配置している（Vercel は package.json + next.config.ts を解釈する）。

export const vercelDeploymentNotes = {
  runtime: "nodejs24.x",
  fluidCompute: true,
} as const;
