-- opciones que no quiero en el menu
local hidden = { ["Restore Session"] = true, ["Lazy Extras"] = true, ["Lazy"] = true, ["Quit"] = true }

return {
  {
    "folke/snacks.nvim",
    opts = function(_, opts)
      local preset = opts.dashboard.preset
      preset.keys = vim.tbl_filter(function(item)
        return not hidden[item.desc]
      end, preset.keys)

      preset.header = [[
                                                                        
        ████ ██████           █████      ██                       
       ███████████             █████                               
       █████████ ███████████████████ ███   ███████████     
      █████████  ███    █████████████ █████ ██████████████     
     █████████ ██████████ █████████ █████ █████ ████ █████     
   ███████████ ███    ███ █████████ █████ █████ ████ █████    
  ██████  █████████████████████ ████ █████ █████ ████ ██████   
                                                                          ]]

      local github = require("config.github")

      -- menu centrado y del mismo ancho que el calendario
      local function menu()
        local width = github.width() or 54
        local items = vim.tbl_map(function(item)
          return {
            key = item.key,
            action = item.action,
            align = "center",
            text = {
              { item.icon, hl = "SnacksDashboardIcon", width = 3 },
              { item.desc, hl = "SnacksDashboardDesc", width = width - 4 },
              { item.key, hl = "SnacksDashboardKey" },
            },
          }
        end, preset.keys)
        -- q sigue cerrando nvim, sin ocupar una linea en el menu
        items[#items + 1] = { key = "q", action = ":qa", hidden = true }
        return items
      end

      opts.dashboard.sections = {
        { section = "header" },
        { menu, gap = 1, padding = 2 },
        github.section(),
        { section = "startup" },
      }
    end,
  },
}
