return {
  {
    "petertriho/nvim-scrollbar",
    lazy = false,
    opts = {
      -- sin minimapa ni barra de scroll en el dashboard
      exclude = { filetypes = { snacks_dashboard = true } },
      scrollbar = {
        preset = "vscode",
        autohide = false,
        hide_if_all_visible = false,
        track = { highlight = "PmenuSbar" },
        thumb = { blend = 0, highlight = "Search" },
      },
      minimap = {
        enabled = true,
        preset = "vscode",
      },
      providers = {
        search = { incsearch = true },
        gitsigns = true,
      },
    },
  },
}
