-- Calendario de contribuciones de GitHub para el dashboard (usa `gh`).
-- Se pinta desde una copia local y se actualiza en segundo plano.

local M = {}

local CACHE = vim.fn.stdpath("cache") .. "/github-contributions.json"
local QUERY = [[query{viewer{contributionsCollection{contributionCalendar{
  totalContributions weeks{contributionDays{date weekday contributionLevel contributionCount}}}}}}]]
local LEVELS = { NONE = 0, FIRST_QUARTILE = 1, SECOND_QUARTILE = 2, THIRD_QUARTILE = 3, FOURTH_QUARTILE = 4 }
local MONTHS = { "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec" }
local LABELS = { [1] = "Mon ", [3] = "Wed ", [5] = "Fri " }
local CELL = "■"

local fetched = false -- una sola consulta por sesion

local function color(name, attr)
  return vim.api.nvim_get_hl(0, { name = name, link = false })[attr]
end

local function mix(a, b, amount)
  local out = 0
  for _, shift in ipairs({ 16, 8, 0 }) do
    local x, y = bit.band(bit.rshift(a, shift), 255), bit.band(bit.rshift(b, shift), 255)
    out = out + bit.lshift(math.floor(x * amount + y * (1 - amount) + 0.5), shift)
  end
  return out
end

-- tonos del color del logo sobre el fondo del theme
local function set_highlights()
  local accent = color("SnacksDashboardHeader", "fg") or color("Title", "fg") or 0x39d353
  local bg = color("Normal", "bg") or 0x000000
  local muted = color("Comment", "fg") or 0x808080
  vim.api.nvim_set_hl(0, "GithubLevel0", { fg = mix(muted, bg, 0.25) })
  for level, amount in ipairs({ 0.4, 0.6, 0.8, 1 }) do
    vim.api.nvim_set_hl(0, "GithubLevel" .. level, { fg = mix(accent, bg, amount) })
  end
end

vim.api.nvim_create_autocmd("ColorScheme", { callback = set_highlights })

local function read_cache()
  local file = io.open(CACHE, "r")
  if not file then
    return
  end
  local raw = file:read("*a")
  file:close()
  local ok, data = pcall(vim.json.decode, raw)
  return ok and data or nil
end

local function refresh()
  if fetched or vim.fn.executable("gh") == 0 then
    return
  end
  fetched = true
  vim.system({ "gh", "api", "graphql", "-f", "query=" .. QUERY }, { text = true, timeout = 10000 }, function(res)
    vim.schedule(function()
      if res.code ~= 0 then
        return -- sin internet o sin sesion: se queda la copia local
      end
      local ok, data = pcall(function()
        return vim.json.decode(res.stdout).data.viewer.contributionsCollection.contributionCalendar
      end)
      if not ok then
        return
      end
      if not vim.deep_equal(data, read_cache()) then
        local file = io.open(CACHE, "w")
        if file then
          file:write(vim.json.encode(data))
          file:close()
          Snacks.dashboard.update()
        end
      end
    end)
  end)
end

-- "1336" -> "1,336"
local function commas(n)
  return (tostring(n):reverse():gsub("(%d%d%d)", "%1,"):reverse():gsub("^,", ""))
end

-- cada semana ocupa 2 columnas: cuadrito + espacio
local function month_row(weeks)
  local row, previous = "", nil
  for i, week in ipairs(weeks) do
    local month = tonumber(week.contributionDays[1].date:sub(6, 7))
    local col = (i - 1) * 2
    -- solo si hay sitio: no encima del mes anterior ni cortado al final
    -- el primer mes se omite si apenas asoma una o dos semanas
    local next_week = weeks[i + 2]
    local sliver = i == 1 and next_week and tonumber(next_week.contributionDays[1].date:sub(6, 7)) ~= month
    if month ~= previous and not sliver and (#row == 0 or #row < col) and col + 3 <= #weeks * 2 then
      row = row .. (" "):rep(col - #row) .. MONTHS[month]
    end
    previous = month
  end
  return "    " .. row .. (" "):rep(#weeks * 2 - #row)
end

local function calendar(weeks)
  local chunks = { { month_row(weeks) .. "\n", hl = "SnacksDashboardDesc" } }
  for weekday = 0, 6 do
    chunks[#chunks + 1] = { LABELS[weekday] or "    ", hl = "SnacksDashboardDesc" }
    for _, week in ipairs(weeks) do
      local cell, level = " ", 0 -- la primera y la ultima semana pueden estar incompletas
      for _, day in ipairs(week.contributionDays) do
        if day.weekday == weekday then
          cell, level = CELL, LEVELS[day.contributionLevel] or 0
        end
      end
      chunks[#chunks + 1] = { cell .. " ", hl = "GithubLevel" .. level }
    end
    if weekday < 6 then
      chunks[#chunks + 1] = { "\n" }
    end
  end
  return chunks
end

-- racha actual (hoy sin commits todavia no la corta), mejor dia y ultimos 7 dias
local function stats(data)
  local counts = {}
  for _, week in ipairs(data.weeks) do
    for _, day in ipairs(week.contributionDays) do
      counts[#counts + 1] = day.contributionCount or 0
    end
  end
  local streak, best, recent = 0, 0, 0
  for i, count in ipairs(counts) do
    best = math.max(best, count)
    if i > #counts - 7 then
      recent = recent + count
    end
  end
  local last = counts[#counts] == 0 and #counts - 1 or #counts
  while last > 0 and counts[last] > 0 do
    streak, last = streak + 1, last - 1
  end
  return streak, best, recent
end

-- "texto .... texto" repartido en `width` columnas
local function spread(left, right, width)
  local used = 0
  for _, chunk in ipairs(vim.list_extend(vim.list_extend({}, left), right)) do
    used = used + vim.api.nvim_strwidth(chunk[1])
  end
  local out = vim.list_extend({}, left)
  out[#out + 1] = { (" "):rep(math.max(1, width - used)) }
  return vim.list_extend(out, right)
end

local function value(text)
  return { text, hl = "SnacksDashboardSpecial" }
end

local function label(text)
  return { text, hl = "SnacksDashboardFooter" }
end

-- semanas que se muestran (~6 meses): asi mide casi lo mismo que el logo y el menu
local WEEKS = 28

-- nil si el calendario no cabe o todavia no hay datos
local function visible_weeks(data)
  if vim.o.lines < 40 or vim.o.columns < 64 or not data then
    return
  end
  return math.min(#data.weeks, WEEKS)
end

--- columnas que ocupa el calendario, para alinear el menu con el
function M.width()
  local count = visible_weeks(read_cache())
  return count and 4 + count * 2 - 1
end

--- seccion para `dashboard.sections`
function M.section()
  return function()
    refresh()
    local data = read_cache()
    local count = visible_weeks(data)
    if not count then
      return {} -- no cabe o todavia no hay datos
    end
    set_highlights()

    -- las semanas mas recientes que entren en la ventana
    local weeks = vim.list_slice(data.weeks, #data.weeks - count + 1)
    local width = 4 + count * 2 - 1
    local streak, best, recent = stats(data)

    local legend = { label("Less ") }
    for level = 0, 4 do
      legend[#legend + 1] = { CELL .. " ", hl = "GithubLevel" .. level }
    end
    legend[#legend + 1] = label("More")

    local total = { value(commas(data.totalContributions)), label(" contributions in the last year") }
    local summary = {
      value(tostring(streak)),
      label(" day streak  ·  "),
      value(tostring(recent)),
      label(" this week  ·  "),
      value(tostring(best)),
      label(" best day"),
    }

    return {
      { align = "center", padding = 1, text = spread(total, legend, width) },
      { align = "center", padding = 1, text = calendar(weeks) },
      { align = "center", padding = 1, text = spread(summary, {}, width) },
    }
  end
end

return M
