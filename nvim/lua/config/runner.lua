-- <leader>r corre el archivo actual en una terminal abajo (se queda abierta para ver la salida)
local M = {}

local function cache_dir()
  local dir = vim.fn.stdpath("cache") .. "/run"
  vim.fn.mkdir(dir, "p")
  return dir
end

-- devuelve el comando segun el tipo de archivo (f = ruta ya escapada, name = nombre sin extension)
local runners = {
  python = function(f) return "python3 " .. f end,
  go = function(f) return "go run " .. f end,
  javascript = function(f) return "node " .. f end,
  sh = function(f) return "bash " .. f end,
  lua = function(f) return "nvim -l " .. f end,
  cpp = function(f, out) return ("clang++ -std=c++17 -Wall %s -o %s && %s"):format(f, out, out) end,
  c = function(f, out) return ("clang -Wall %s -o %s && %s"):format(f, out, out) end,
}

local last

function M.run()
  local ft = vim.bo.filetype
  local build = runners[ft]
  if not build then
    return vim.notify("No se como correr archivos '" .. (ft == "" and "sin tipo" or ft) .. "'", vim.log.levels.WARN)
  end
  if vim.api.nvim_buf_get_name(0) == "" then
    return vim.notify("Guarda el archivo primero", vim.log.levels.WARN)
  end
  vim.cmd("silent! update")

  local path = vim.fn.expand("%:p")
  local out = cache_dir() .. "/" .. vim.fn.expand("%:t:r")
  local cmd = build(vim.fn.shellescape(path), vim.fn.shellescape(out))

  if last and last:valid() then
    last:close()
  end
  last = Snacks.terminal.open(cmd, {
    cwd = vim.fn.expand("%:p:h"),
    auto_close = false,
    start_insert = false,
    auto_insert = false,
    win = { position = "bottom", height = 0.3 },
  })
end

vim.keymap.set("n", "<leader>r", M.run, { desc = "Run file" })

return M
