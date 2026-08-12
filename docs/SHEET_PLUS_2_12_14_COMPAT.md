# Sheet Plus 2.12.14 compatibility

This fork keeps `obsidian-sheet-plus-mcp-server` 0.0.6 compatible with the
REST contract exposed by Obsidian Sheet Plus 2.12.14.

## Fixed contracts

- `set_filter_criteria` accepts a worksheet-absolute zero-based column index or
  a column letter. It sends `column` at the REST payload top level.
- Legacy `criteria.column` and `type: "equals"` calls remain accepted.
- Condition filters are evaluated against the selected range and converted to
  the value-filter representation supported by Sheet Plus 2.12.14.
- MCP alignment names are converted to the names consumed by the plugin.
- Relative date and average conditional-format rules are converted to
  equivalent rules supported by the plugin version.

## Run from GitHub

Node.js 20 or 22 is recommended. The repository has a `prepare` script, so npm
builds TypeScript automatically when installed directly from GitHub.

```json
{
  "mcpServers": {
    "obsidian-sheet-plus-mcp-server": {
      "command": "npx",
      "args": [
        "--yes",
        "github:l2ktech/obsidian-sheet-plus-mcp-server#main"
      ],
      "env": {
        "OBSIDIAN_SHEET_PLUS_API_KEY": "<read from your local secret store>",
        "OBSIDIAN_SHEET_PLUS_BASE_URL": "http://<host-running-obsidian>:33000"
      }
    }
  }
}
```

Use `127.0.0.1` only when Obsidian and the MCP client run on the same device.
For another device, use the LAN address of the Mac that is running Obsidian and
Sheet Plus. Do not commit the API key to this repository.

## Verification

```bash
npm ci
npm test
```

The test suite covers the top-level column contract, legacy calls, condition
materialization, out-of-range validation, REST payload shape, alignment mapping,
and compatibility conversions for date and average conditional formatting.
