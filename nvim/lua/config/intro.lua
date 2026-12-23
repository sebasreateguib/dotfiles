-- Intro "hexrain": lluvia hexadecimal; unas gotas escriben el logo del dashboard con
-- caracteres hex, se imprime solido linea por linea y aparecen el menu y el calendario.
-- Cualquier tecla la salta. :Hexrain la repite.

local FRAME_MS = 30
local PRELUDE_PAUSES = { 13, 8, 5 } -- frames tras cada bloque: ~390, 240 y 150 ms
local RAIN_FRAMES = 22 -- ~0.7 s de lluvia
local FORM_FRAMES = 30 -- ~0.9 s de gotas formando el logo
local HEX_FRAMES = 10 -- ~0.3 s con el logo completo en hex
local PRINT_ROW_FRAMES = 4 -- ~0.12 s por cada linea del logo que se imprime
local HOLD_FRAMES = 4 -- pausa con el logo solido
local CLEAR_FRAMES = 14 -- ~0.4 s apagando la lluvia
local REVEAL_FRAMES = 16 -- ~0.5 s apareciendo el menu

-- las gotas salen casi a la vez, asi el logo se escribe en orden, de arriba hacia abajo
local DROP_JITTER = 0.12

local DIM = 0.6 -- cuanto se apaga la lluvia mientras se forma el logo (0 = nada, 1 = del todo)

local ns = vim.api.nvim_create_namespace("hexrain")
local stop -- cierra la intro en curso

-- color del primer grupo del theme que tenga uno
local function theme_color(attr, ...)
  for _, name in ipairs({ ... }) do
    local hl = vim.api.nvim_get_hl(0, { name = name, link = false })
    if hl[attr] then
      return hl[attr]
    end
  end
end

local function mix(a, b, amount)
  local out = 0
  for _, shift in ipairs({ 16, 8, 0 }) do
    local x, y = bit.band(bit.rshift(a, shift), 255), bit.band(bit.rshift(b, shift), 255)
    out = out + bit.lshift(math.floor(x * amount + y * (1 - amount) + 0.5), shift)
  end
  return out
end

-- se calculan desde el theme activo; `dim` (0 a 1) apaga la lluvia hasta el color de fondo
local function set_highlights(dim)
  local bg = theme_color("bg", "Normal") or 0x000000
  local fg = theme_color("fg", "Normal") or 0xffffff
  local logo = theme_color("fg", "SnacksDashboardHeader", "Title", "Function") or fg
  local muted = theme_color("fg", "Comment", "LineNr") or fg
  local keep = 1 - (dim or 0)
  vim.api.nvim_set_hl(0, "HexrainOffset", { fg = mix(muted, bg, keep) })
  vim.api.nvim_set_hl(0, "HexrainText", { fg = mix(logo, bg, keep) })
  vim.api.nvim_set_hl(0, "HexrainBright", { fg = mix(fg, bg, keep), bold = true })
  vim.api.nvim_set_hl(0, "HexrainDrop", { fg = mix(fg, logo, 0.6), bold = true })
  -- logo aun en hex: mas brillante que el final para que se lea sobre la lluvia
  local light = vim.o.background == "light" and 0x000000 or 0xffffff
  vim.api.nvim_set_hl(0, "HexrainInk", { fg = mix(light, logo, 0.45), bold = true })
  -- lluvia pegada a las letras: casi apagada
  vim.api.nvim_set_hl(0, "HexrainShade", { fg = mix(logo, bg, 1 - math.min(0.93, (dim or 0) * 1.3)) })
  vim.api.nvim_set_hl(0, "HexrainLogo", { fg = logo }) -- igual que en el dashboard
end

local function random_hex()
  return string.format("%x", math.random(0, 15))
end

-- una linea estilo xxd: "offset: abcd ef01 ...  ascii"
local function make_line(offset, bytes)
  local hex, ascii = {}, {}
  for i = 1, bytes do
    local b = math.random(0, 255)
    hex[#hex + 1] = string.format(i % 2 == 0 and "%02x " or "%02x", b)
    ascii[#ascii + 1] = (b >= 32 and b < 127) and string.char(b) or "."
  end
  return string.format("%08x: %s %s", offset, table.concat(hex), table.concat(ascii))
end

-- celdas de pantalla que ocupa el logo del dashboard; el segundo valor dice si esta a la vista
local function logo_cells()
  local cells = {}
  local function add(line, x, y)
    for _, char in ipairs(vim.fn.split(line, [[\zs]])) do
      if char ~= " " then
        cells[#cells + 1] = { x = x, y = y, glyph = char }
      end
      x = x + vim.fn.strdisplaywidth(char)
    end
  end

  for _, win in ipairs(vim.api.nvim_tabpage_list_wins(0)) do
    local buf = vim.api.nvim_win_get_buf(win)
    if vim.bo[buf].filetype == "snacks_dashboard" then
      -- el logo es el bloque de lineas seguidas donde aparece el primer "█"
      -- (su ultima fila, la de las puntas, no tiene ninguno)
      local lines = vim.api.nvim_buf_get_lines(buf, 0, -1, false)
      local first
      for lnum, line in ipairs(lines) do
        if line:find("█", 1, true) then
          first = lnum
          break
        end
      end
      while first and first > 1 and lines[first - 1]:find("%S") do
        first = first - 1
      end
      while first and lines[first] and lines[first]:find("%S") do
        local pos = vim.fn.screenpos(win, first, 1)
        if pos.row > 0 then
          add(lines[first], pos.col, pos.row)
        end
        first = first + 1
      end
    end
  end
  if #cells > 0 then
    return cells, true
  end

  -- sin dashboard a la vista (`:Hexrain` desde un archivo): el logo va centrado
  local ok, header = pcall(function()
    return Snacks.config.dashboard.preset.header
  end)
  local lines = ok and vim.split(header, "\n") or {}
  local top = math.floor((vim.o.lines - #lines) / 2)
  for i, line in ipairs(lines) do
    add(line, math.floor((vim.o.columns - vim.fn.strdisplaywidth(line)) / 2) + 1, top + i)
  end
  return cells, false
end

local function play()
  if stop then
    stop()
  end
  set_highlights()

  local width, height = vim.o.columns, vim.o.lines
  local bytes = math.max(2, math.floor((width - 12) * 2 / 7))
  bytes = bytes - bytes % 2
  local per_frame = math.max(1, math.ceil(height / 20))
  local prelude_rows = math.max(1, math.floor(height / (#PRELUDE_PAUSES + 1)))

  -- ventana flotante encima de todo, desde la fila `row` hasta abajo
  local function open_float(row)
    local buf = vim.api.nvim_create_buf(false, true)
    vim.bo[buf].bufhidden = "wipe"
    local win = vim.api.nvim_open_win(buf, false, {
      relative = "editor",
      row = row,
      col = 0,
      width = width,
      height = height - row,
      style = "minimal",
      border = "none",
      focusable = false,
      zindex = 250,
      noautocmd = true,
    })
    vim.wo[win].winhighlight = "NormalFloat:Normal"
    vim.wo[win].wrap = false
    return win, buf
  end

  local win, buf = open_float(0)

  -- esconde el cursor mientras dura la intro
  local guicursor = vim.o.guicursor
  vim.api.nvim_set_hl(0, "HexrainCursor", { blend = 100, nocombine = true })
  vim.o.guicursor = "a:HexrainCursor"

  local timer = assert(vim.uv.new_timer())
  local frame, offset, done = 0, 0, false
  local block, wait = 0, 0

  local function finish()
    if done then
      return
    end
    done, stop = true, nil
    timer:stop()
    timer:close()
    vim.on_key(nil, ns)
    vim.o.guicursor = guicursor
    if vim.api.nvim_win_is_valid(win) then
      vim.api.nvim_win_close(win, true)
    end
  end
  stop = finish

  local rows = {} -- lineas de lluvia, de arriba hacia abajo
  for i = 1, height do
    rows[i] = { text = "" }
  end

  -- se imprime una linea debajo de otra, de arriba hacia abajo; al llegar al fondo la
  -- pantalla sigue bajando con el texto, como una terminal
  local next_row = 1
  local function scroll(count)
    for _ = 1, count do
      -- 1 de cada 6 lineas brilla mas
      local group = math.random(6) == 1 and "HexrainBright" or "HexrainText"
      local row = { text = make_line(offset, bytes), group = group }
      offset = offset + bytes
      if next_row <= height then
        rows[next_row] = row
        next_row = next_row + 1
      else
        table.remove(rows, 1)
        rows[#rows + 1] = row
      end
    end
  end

  -- cada celda de lluvia tiene su momento para desaparecer: primero el centro, con algo de azar
  local vanish = {}
  for y = 1, height do
    vanish[y] = {}
    for x = 1, width do
      local dx, dy = (x / width - 0.5) * 2, (y / height - 0.5) * 2
      local distance = math.min(1, math.sqrt(dx * dx + dy * dy))
      vanish[y][x] = 0.65 * math.random() + 0.35 * distance
    end
  end

  local logo = {} -- logo[y][x] = celda del logo
  local drops = {} -- drops[x] = cuando sale la gota de esa columna (0 a DROP_JITTER)
  local shade = {} -- shade[y][x] = celda pegada a una letra
  local top, bottom, left, right = height, 1, width, 1
  local on_dashboard = false

  local function prepare_logo()
    -- el dashboard se dibujo antes de que la pantalla terminara de acomodarse y podria
    -- bajar una fila despues: se redibuja ya (tapado por la intro) antes de medir el logo
    pcall(function()
      Snacks.dashboard.update()
    end)
    local cells
    cells, on_dashboard = logo_cells()
    for _, c in ipairs(cells) do
      top, bottom = math.min(top, c.y), math.max(bottom, c.y)
      left, right = math.min(left, c.x), math.max(right, c.x)
      c.char = random_hex()
      logo[c.y] = logo[c.y] or {}
      logo[c.y][c.x] = c
      drops[c.x] = drops[c.x] or DROP_JITTER * math.random()
      for y = c.y - 1, c.y + 1 do
        shade[y] = shade[y] or {}
        for x = c.x - 2, c.x + 2 do
          shade[y][x] = true
        end
      end
    end
  end

  -- form: avance de las gotas; fade: cuanta lluvia ya se borro; ink: avance del barrido
  local function render(form, fade, ink)
    local lines, marks = {}, {}
    local progress = ink * (bottom - top + 1) -- cuantas lineas del logo ya se imprimieron
    for y = 1, height do
      local text = rows[y].text:sub(1, width)
      local out, byte = {}, 0
      for x = 1, width do
        local char = x <= #text and text:sub(x, x) or " "
        local cell = logo[y] and logo[y][x]
        -- fila por la que va la gota de esta columna
        local head = form > 0 and drops[x] and top - 4 + (form - drops[x]) / (1 - DROP_JITTER) * (bottom - top + 7)
        local group
        if cell and head and head >= y + 2 then
          local k = y - top -- linea del logo, desde 0
          if progress >= k + 0.5 then
            char, group = cell.glyph, "HexrainLogo"
          elseif progress >= k then
            char, group = cell.glyph, "HexrainDrop" -- destello: la linea que se esta imprimiendo
          else
            if math.random() < 0.08 then
              cell.char = random_hex()
            end
            char, group = cell.char, "HexrainInk"
          end
        elseif cell and head and head >= y then
          char, group = random_hex(), "HexrainDrop"
        elseif fade > 0 and vanish[y][x] <= fade then
          char = " "
        elseif head and math.floor(head) == y and y >= top - 3 and y <= bottom then
          group = "HexrainDrop"
        elseif shade[y] and shade[y][x] and char ~= " " then
          group = "HexrainShade"
        end
        out[x] = char
        if group then
          local last = marks[#marks]
          if last and last.row == y - 1 and last.stop == byte and last.group == group then
            last.stop = byte + #char
          else
            marks[#marks + 1] = { row = y - 1, start = byte, stop = byte + #char, group = group }
          end
        end
        byte = byte + #char
      end
      lines[y] = table.concat(out)
    end

    vim.api.nvim_buf_clear_namespace(buf, ns, 0, -1)
    vim.api.nvim_buf_set_lines(buf, 0, -1, false, lines)
    for y, row in ipairs(rows) do
      if row.group and #lines[y] > 10 then
        vim.api.nvim_buf_set_extmark(buf, ns, y - 1, 0, { end_col = 9, hl_group = "HexrainOffset", priority = 100 })
        vim.api.nvim_buf_set_extmark(buf, ns, y - 1, 10, { end_col = #lines[y], hl_group = row.group, priority = 100 })
      end
    end
    for _, m in ipairs(marks) do
      vim.api.nvim_buf_set_extmark(buf, ns, m.row, m.start, { end_col = m.stop, hl_group = m.group, priority = 200 })
    end
  end

  local function step()
    -- arranque en frio: cada bloque espera menos que el anterior
    if wait > 0 then
      wait = wait - 1
      return
    end
    if block < #PRELUDE_PAUSES then
      block = block + 1
      wait = PRELUDE_PAUSES[block] - 1
      scroll(prelude_rows)
      render(0, 0, 0)
      return
    end

    frame = frame + 1
    local formed = RAIN_FRAMES + FORM_FRAMES
    local printing = formed + HEX_FRAMES
    local print_frames = math.max(0, bottom - top + 1) * PRINT_ROW_FRAMES
    local clearing = printing + print_frames + HOLD_FRAMES
    local revealing = clearing + CLEAR_FRAMES

    if frame <= RAIN_FRAMES then
      scroll(per_frame)
      render(0, 0, 0)
    elseif frame <= clearing then
      if frame == RAIN_FRAMES + 1 then
        prepare_logo() -- aqui el dashboard ya esta dibujado
      end
      if frame % 2 == 0 then
        scroll(1) -- la lluvia frena
      end
      local t = math.min(1, (frame - RAIN_FRAMES) / FORM_FRAMES)
      set_highlights(DIM * math.min(1, t * 2.5))
      render(t, 0, math.max(0, math.min(1, (frame - printing) / math.max(1, print_frames))))
    elseif frame <= revealing then
      local t = (frame - clearing) / CLEAR_FRAMES
      set_highlights(DIM + (1 - DIM) * t)
      render(1, t, 1)
    else
      local t = (frame - revealing) / REVEAL_FRAMES
      if t >= 1 then
        return finish()
      end
      -- el logo ya es identico al del dashboard: se destapa, y solo se cubre lo de abajo
      if on_dashboard and frame == revealing + 1 then
        local cover = open_float(math.min(bottom, height - 1))
        vim.api.nvim_win_close(win, true)
        win = cover
      end
      vim.wo[win].winblend = math.floor(t * t * (3 - 2 * t) * 100)
    end
  end

  timer:start(
    0,
    FRAME_MS,
    vim.schedule_wrap(function()
      if done then
        return
      end
      if not vim.api.nvim_win_is_valid(win) then
        return finish()
      end
      local ok, err = pcall(step)
      if not ok then
        finish()
        vim.notify("hexrain: " .. tostring(err), vim.log.levels.WARN)
      end
    end)
  )

  vim.on_key(function()
    vim.schedule(finish)
  end, ns)
end

-- si cambias de theme con la intro en pantalla, se actualiza
vim.api.nvim_create_autocmd("ColorScheme", {
  callback = function()
    set_highlights()
  end,
})

vim.api.nvim_create_user_command("Hexrain", play, { desc = "Repetir la intro hexrain" })

-- solo al abrir `nvim` sin archivos (no al editar un commit, leer stdin, etc.)
vim.api.nvim_create_autocmd("UIEnter", {
  once = true,
  callback = function()
    local empty = vim.api.nvim_buf_line_count(0) == 1 and vim.api.nvim_buf_get_lines(0, 0, 1, false)[1] == ""
    if vim.fn.argc(-1) == 0 and (empty or vim.bo.filetype == "snacks_dashboard") then
      play()
    end
  end,
})
