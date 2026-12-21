return {
  {
    "folke/snacks.nvim",
    init = function()
      vim.api.nvim_create_user_command("Dashboard", function()
        Snacks.dashboard()
      end, { desc = "Open the Neovim dashboard" })
      vim.api.nvim_create_user_command("Detect", function()
        vim.cmd("filetype detect")
      end, { desc = "Detect the current buffer filetype" })
      vim.api.nvim_create_user_command("Lazygit", function()
        Snacks.lazygit()
      end, { desc = "Open Lazygit in Neovim" })
      vim.cmd("cnoreabbrev lazygit Lazygit")
    end,
  },
}
