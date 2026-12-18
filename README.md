
<img width="1672" height="941" alt="image" src="https://github.com/user-attachments/assets/fa7a1c9c-c75d-4915-89d6-0a975dbc8a49" />

# El Mister V3

FC 26 como **motor de juego**; esta app es la **fuente de verdad** de la gestión
(según la filosofía de GAFFER). A diferencia de la V2 (solo lectura), acá hay un
canal de **escritura** hacia el juego.

## Arquitectura

```
app (fuente de verdad)  ──POST /api/commands──▶ commands/<id>.json
                                                      │
                                (en el juego: Live Editor → Lua → Execute → elmister_v3_auto.lua)
                                                      ▼
                                               bridge ejecuta la acción
                                               (EditDBTableField / SetUserTransferBudget /
                                                SetPlayerMorale / TransferPlayer / ...)
                                                      │
                                                      ▼
app ◀── resultados en results/<id>.json ── watch/consume ──
```

## Canales

- **Lectura**: `dumps/<save_uid>/` — el bridge exporta `meta.json` (señal final),
  `club.json`, `players.json`, `market.json`, `transfers.json`, `scouting.json`,
  `scout_market.json`, `youth.json`, `standings.json`, `career.json`,
  `fixtures.json`, `stats.json`; además `faces/` (minifaces PNG, solo en
  ejecución manual porque bloquea el juego ~2s/jugador).
- **Escritura**: `commands/<id>.json` → bridge → `results/<id>.json`.
  Solo usa la API v1 documentada del Live Editor (tablas + setters de manager),
  nada de offsets de memoria.

## Setup

```
npm install
npm run bridge:install        # copia fc_auto.lua al Live Editor (elmister_v3_auto.lua)
npm run dev                   # server :4311 + web :5174
```

En el juego: abrir un save de Carrera → Live Editor → Lua → Execute →
`elmister_v3_auto.lua`. Ese script procesa los comandos pendientes y exporta el dump.

## Acciones soportadas por el bridge

`ping`, `set_transfer_budget`, `set_player_morale|form|sharpness|fitness`,
`set_field`, `insert_row`, `delete_row`, `transfer_player`, `loan_player`,
`release_player`, `add_to_transfer_list`, `add_to_loan_list`, `remove_from_lists`.
