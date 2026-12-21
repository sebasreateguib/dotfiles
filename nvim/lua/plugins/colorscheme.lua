return {
  -- 1. Añadir el plugin de Oldworld
  {
    "dgox16/oldworld.nvim",
    lazy = false,
    priority = 1000, -- Asegura que cargue al inicio para evitar parpadeos
    opts = {
      variant = "default", -- Opciones: "default" o "cooler" (tonos un poco más fríos)
      styles = {
        comments = { italic = true },
        keywords = { italic = true },
        functions = { bold = true },
        variables = {},
      },
      transparent = false, -- Cambia a true si en algún momento quieres fondo transparente
    },
    config = function(_, opts)
      require("oldworld").setup(opts)
    end,
  },

  -- Rose Pine, el mismo theme que usa Ghostty
  { "rose-pine/neovim", name = "rose-pine", lazy = true },

  -- 2. LazyVim carga el ultimo theme elegido con :theme (Oldworld si no hay ninguno)
  {
    "LazyVim/LazyVim",
    opts = {
      colorscheme = function()
        require("config.theme").load()
      end,
    },
  },
}
