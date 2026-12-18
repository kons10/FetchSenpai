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
                  branch: { type: "string", description: "Brunch name（When omitted, use main）" },
                  max_length: { type: "number", description: "Max length（default: 30000）" },
                  start_index: { type: "number", description: "start index（default: 0）" },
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
