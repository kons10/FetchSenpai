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
          serverInfo: { name: "cf-fetch-mcp", version: "1.1.0" },
        },
      });
    }

    if (method === "tools/list") {
      return reply({
        result: {
          tools: [
            {
              name: "fetch_url",
              description: "Fetches the webpage or text from the specified URL.",
              inputSchema: {
                type: "object",
                properties: {
                  url: { type: "string", description: "Target URL" },
                  max_length: { type: "number", description: "Max length（default: 30000）" },
                  start_index: { type: "number", description: "Start index（default: 0）" },
                },
                required: ["url"],
              },
            },
            {
              name: "fetch_github_file",
              description: "Retrieve files (such as README.md, llms.txt, etc.) from a GitHub repository.",
              inputSchema: {
                type: "object",
                properties: {
                  owner: { type: "string", description: "user or orgs" },
                  repo: { type: "string", description: "Repository" },
                  path: { type: "string", description: "File path" },
                  branch: { type: "string", description: "Branch name（When omitted, use main）" },
                  max_length: { type: "number", description: "Max length（default: 30000）" },
                  start_index: { type: "number", description: "start index（default: 0）" },
                },
                required: ["owner", "repo", "path"],
              },
            },
            {
              name: "search_yahoo_realtime",
              description: "Yahoo!リアルタイム検索APIを使ってX（旧Twitter）の投稿や画像・動画を検索する。",
              inputSchema: {
                type: "object",
                properties: {
                  query: { type: "string", description: "検索キーワード（OR, -除外, ID:user, #tag, URL:domain 等が使用可能）" },
                  popular: { type: "boolean", description: "人気順にする場合は true（省略時は新着順）" },
                  results: { type: "number", description: "取得件数（1〜40、既定値: 20）" },
                  mtype: { type: "string", enum: ["image", "video"], description: "メディア絞り込み（image または video）" },
                  start: { type: "number", description: "取得開始位置（1始まり、上限10000）" },
                  oldest_tweet_id: { type: "string", description: "続きを取得するためのカーソル用ツイートID" },
                  since: { type: "number", description: "このUnixタイムスタンプ（秒）以降のみ" },
                  until: { type: "number", description: "このUnixタイムスタンプ（秒）以前のみ" },
                  max_length: { type: "number", description: "Max length（default: 30000）" },
                  start_index: { type: "number", description: "Start index（default: 0）" },
                },
                required: ["query"],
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

      if (params?.name === "search_yahoo_realtime") {
        const searchParams = new URLSearchParams({
          p: String(args.query ?? ""),
          results: String(Math.min(Math.max(Number(args.results) || 20, 1), 40)),
        });
        if (args.popular) searchParams.set("md", "h");
        if (args.mtype === "image" || args.mtype === "video") searchParams.set("mtype", args.mtype);
        if (args.start != null) searchParams.set("start", String(args.start));
        if (args.oldest_tweet_id) searchParams.set("oldestTweetId", String(args.oldest_tweet_id));
        if (args.since != null) searchParams.set("since", String(args.since));
        if (args.until != null) searchParams.set("until", String(args.until));

        const targetUrl = `https://search.yahoo.co.jp/realtime/api/v1/pagination?${searchParams.toString()}`;
        try {
          const res = await fetch(targetUrl, {
            headers: {
              "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
              Accept: "application/json, text/plain, */*",
              Referer: "https://search.yahoo.co.jp/realtime/search",
            },
          });
          const fullText = await res.text();
          if (!res.ok) {
            return reply({
              result: { content: [{ type: "text", text: `HTTP ${res.status}: ${fullText.slice(0, 500)}` }], isError: true },
            });
          }

          let output = fullText;
          try {
            const data = JSON.parse(fullText);
            const entries = (data?.timeline?.entry ?? []).map((e) => ({
              id: e.id,
              url: e.url,
              createdAt: e.createdAt,
              body: e.displayTextBody ?? e.displayText,
              name: e.name,
              screenName: e.screenName,
              likesCount: e.likesCount,
              rtCount: e.rtCount,
              media: (e.media ?? []).map((m) => ({
                type: m.type,
                url: m.item?.mediaUrl,
                duration: m.item?.duration,
              })),
            }));
            output = JSON.stringify({ count: entries.length, entries }, null, 2);
          } catch {
            // JSON解析失敗時は生テキストを返す
          }

          const sliced = output.slice(start, start + maxLen);
          const info =
            output.length > start + maxLen
              ? `\n\n--- [省略: 全 ${output.length} 文字中 ${start}〜${start + sliced.length} 文字目] ---`
              : "";
          return reply({ result: { content: [{ type: "text", text: sliced + info }] } });
        } catch (e) {
          return reply({
            result: { content: [{ type: "text", text: `Error: ${e.message}` }], isError: true },
          });
        }
      }

      let targetUrl = "";

      if (params?.name === "fetch_url") {
        targetUrl = args.url;
      } else if (params?.name === "fetch_github_file") {
        const cleanPath = String(args.path ?? "").replace(/^\/+/, "");
        const branch = args.branch || "main";
        targetUrl = "https://raw.githubusercontent.com/" + args.owner + "/" + args.repo + "/" + branch + "/" + cleanPath;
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
