-- Selector de themes que recuerda la eleccion. :theme o <leader>uC

local M = {}

local FILE = vim.fn.stdpath("state") .. "/theme"
local DEFAULT = "oldworld"

local function saved()
  local file = io.open(FILE, "r")
  if not file then
    return DEFAULT
  end
  local name = vim.trim(file:read("*a"))
  file:close()
  return name ~= "" and name or DEFAULT
end

--- aplica al arrancar el ultimo theme elegido
function M.load()
  if not pcall(vim.cmd.colorscheme, saved()) then
    vim.cmd.colorscheme(DEFAULT) -- por si desinstalaste el que tenias guardado
  end
end

--- lista con vista previa en vivo: Enter lo deja fijo, Esc vuelve al anterior
function M.pick()
  Snacks.picker.colorschemes({
    -- solo los instalados, sin los que Neovim trae de fabrica
    transform = function(item)
      return not vim.startswith(item.file, vim.env.VIMRUNTIME) and item.text ~= "catppuccin-nvim"
    end,
    confirm = function(picker, item)
      picker:close()
      if not item then
        return
      end
      picker.preview.state.colorscheme = nil -- que el cierre no restaure el anterior
      vim.schedule(function()
        vim.cmd.colorscheme(item.text)
        local file = io.open(FILE, "w")
        if file then
          file:write(item.text)
          file:close()
        end
      end)
    end,
  })
end

return M
