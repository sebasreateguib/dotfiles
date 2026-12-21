-- Keymaps are automatically loaded on the VeryLazy event
-- Default keymaps that are always set: https://github.com/LazyVim/LazyVim/blob/main/lua/lazyvim/config/keymaps.lua
-- Add any additional keymaps here

-- Split the current Neovim window
vim.keymap.set("n", "<M-S-v>", "<cmd>vsplit<cr>", { desc = "Split window vertically" })
vim.keymap.set("n", "<M-S-s>", "<cmd>split<cr>", { desc = "Split window horizontally" })
vim.keymap.set("n", "<M-S-w>", "<cmd>close<cr>", { desc = "Close current window" })
vim.keymap.set("n", "<M-h>", "<C-w>W", { desc = "Move to left window" })
vim.keymap.set("n", "<M-l>", "<C-w>w", { desc = "Move to right window" })

-- Alt+Shift+j / Alt+Shift+k: bajar / subir 4 lineas (gj/gk respetan lineas largas que se parten)
vim.keymap.set({ "n", "x" }, "<M-S-j>", function()
  vim.cmd("normal! " .. (vim.v.count1 * 4) .. "gj")
end, { desc = "Down 4 lines" })
vim.keymap.set({ "n", "x" }, "<M-S-k>", function()
  vim.cmd("normal! " .. (vim.v.count1 * 4) .. "gk")
end, { desc = "Up 4 lines" })

-- :preview abre o cierra la vista del markdown en el navegador (igual que <leader>cp)
vim.api.nvim_create_user_command("Preview", function()
  if vim.bo.filetype ~= "markdown" then
    return vim.notify("preview solo funciona en archivos .md", vim.log.levels.WARN)
  end
  vim.cmd("MarkdownPreviewToggle")
end, { desc = "Vista previa de Markdown" })

-- los comandos propios empiezan en mayuscula: esto permite escribirlo en minuscula
vim.cmd([[cnoreabbrev <expr> preview getcmdtype() == ':' && getcmdline() ==# 'preview' ? 'Preview' : 'preview']])

-- :theme (o <leader>uC) abre el selector de themes y guarda la eleccion
vim.api.nvim_create_user_command("Theme", function()
  require("config.theme").pick()
end, { desc = "Elegir theme" })
vim.cmd([[cnoreabbrev <expr> theme getcmdtype() == ':' && getcmdline() ==# 'theme' ? 'Theme' : 'theme']])
vim.keymap.set("n", "<leader>uC", "<cmd>Theme<cr>", { desc = "Colorschemes" })
require("config.runner")
