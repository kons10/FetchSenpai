export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, {
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, Authorization, mcp-session-id",
        },
      });
    }

    if (request.method !== "POST") {
      return new Response("Method Not Allowed", { status: 405 });
    }

    const { id, method, params } = await request.json();
    if (id == null) return new Response(null, { status: 202 });

    const reply = (res) =>
      new Response(JSON.stringify({ jsonrpc: "2.0", id, ...res }), {
        headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
      });

    if (method === "initialize") {
      return reply({
        result: {
          protocolVersion: "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: { name: "cf-fetch-mcp", version: "1.0.0" },
        },
      });
    }

    if (method === "tools/list") {
      return reply({
        result: {
          tools: [
            {
              name: "fetch_url",
              description: "指定したURLのWebページやテキストを取得します。",
              inputSchema: {
                type: "object",
                properties: {
                  url: { type: "string", description: "取得対象のURL" },
                  max_length: { type: "number", description: "最大文字数（既定: 30000）" },
                  start_index: { type: "number", description: "開始位置（既定: 0）" },
                },
                required: ["url"],
              },
            },
            {
              name: "fetch_github_file",
              description: "GitHubリポジトリ内のファイル（README.mdやllms.txt等）を取得します。",
              inputSchema: {
                type: "object",
                properties: {
                  owner: { type: "string", description: "ユーザー名・組織名" },
                  repo: { type: "string", description: "リポジトリ名" },
                  path: { type: "string", description: "ファイルパス" },
                  branch: { type: "string", description: "ブランチ名（省略時はmain）" },
                  max_length: { type: "number", description: "最大文字数（既定: 30000）" },
                  start_index: { type: "number", description: "開始位置（既定: 0）" },
                },
                required: ["owner", "repo", "path"],
              },
            },
          ],
        },
      });
    }

    if (method === "tools/call") {
      const args = params?.arguments ?? {};
      const maxLen = args.max_length ?? 30000;
      const start = args.start_index ?? 0;
      let targetUrl = "";

      if (params?.name === "fetch_url") {
        targetUrl = args.url;
      } else if (params?.name === "fetch_github_file") {
        const cleanPath = String(args.path ?? "").replace(/^\/+/, "");
        targetUrl = `https://githubusercontent.com{args.owner}/${args.repo}/${args.branch || "main"}/${cleanPath}`;
      } else {
        return reply({ error: { code: -32601, message: "Unknown tool" } });
      }

      try {
        const res = await fetch(targetUrl, {
          headers: { "User-Agent": "Mozilla/5.0 (compatible; CF-Fetch-MCP/1.0)" },
        });
        const fullText = await res.text();
        if (!res.ok) {
          return reply({
            result: { content: [{ type: "text", text: `HTTP ${res.status}: ${fullText.slice(0, 500)}` }], isError: true },
          });
        }
        const sliced = fullText.slice(start, start + maxLen);
        const info =
          fullText.length > start + maxLen
            ? `\n\n--- [省略: 全 ${fullText.length} 文字中 ${start}〜${start + sliced.length} 文字目] ---`
            : "";
        return reply({ result: { content: [{ type: "text", text: sliced + info }] } });
      } catch (e) {
        return reply({
          result: { content: [{ type: "text", text: `Error: ${e.message}` }], isError: true },
        });
      }
    }

    return reply({ error: { code: -32601, message: "Method not found" } });
  },
};
