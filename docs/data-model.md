# 数据模型与扩展契约

存储为 SQLite，打开时启用外键。版本记录同时写入 `schema_migrations` 和 `PRAGMA user_version`；高版本库拒绝用旧程序打开。未来迁移在 `Store.__init__` 按版本依次添加，不直接覆盖已有表。

当前 SQLite 版本为 3。版本 2 补充 `white` 地形；版本 3 新增行动卡表 `tactics`、卡组 `units` JSON 列及独立单位示例卡组，保留旧内容与战斗快照。导入导出的 JSON 契约版本仍为 1，与数据库迁移版本独立。

## 表与关联

| 表 | 主要字段 | 关联 |
| --- | --- | --- |
| cards | id, name, type, troop, level, max_hp, attack, movement, range, skills, art, tags, description, version, created_at, updated_at | deck_cards 引用 |
| tactics | id, name, cost, kind, power, range, troop, 元数据 | decks.units 内卡牌引用，事务校验 |
| enemies | 与单位卡同构的数值、技能、角色原画与元数据 | enemy_spawns 引用 |
| terrains | id, name, passable, move_cost, color, effects, 元数据 | terrain_cells 引用 |
| modules | id, name, width, height, 元数据 | terrain_cells、connections、level_modules 引用 |
| terrain_cells | module_id, x, y, terrain_id | (module_id,x,y) 联合主键 |
| connections | id, module_id, x, y, target_module_id, target_x, target_y, kind, bidirectional, condition, 元数据 | 两端引用模块 |
| levels | id, name, base_hp, enemy_base_hp, enabled, config, 元数据 | 布局、布阵、战斗引用 |
| level_modules | level_id, module_id, x, y | 每关每模块一个布局实例 |
| enemy_spawns | level_id, id, wave, enemy_id, x, y, trigger, behavior | 敌人定义和关卡 |
| decks | id, name, config, units, 元数据 | deck_cards（旧版）、battles；units 引用单位与行动卡 |
| deck_cards | deck_id, card_id, count | 按数量计算卡组总牌数 |
| battles | id, level_id, deck_id, turn, ap, base_hp, enemy_base_hp, seed, status, revision, state, initial, timestamps | 关卡、卡组 |
| battle_events | battle_id, seq, turn, actor, action, target, damage, detail | 按战斗和顺序唯一 |
| battle_commands | battle_id, seq, command, state_hash | 复算输入与 SHA-256 |

定义数据不是单张大 JSON 表：常用查询字段独立列，格子、布局、布阵、卡组组成使用关联表。可变技能/效果/条件以及战斗快照用 JSON，SQLite 检查语法，Python 契约进一步检查类型、范围与字段白名单。

战斗 `state` 是运行时聚合：含世界定义快照、棋盘单位、牌库、手牌、弃牌堆、种子/RNG、已入场波次、当前阵营、伤害计数。`initial` 保存起手洗牌后、敌军入场前的不可变快照。单位包含运行时 ID、名字、兵种、等级、上限/当前生命、攻击、移动、射程、技能、阵营、状态数组、是否已行动、位置、叠加卡牌来源。

战斗 JSON 不执行任意代码。导入战斗要从其初始快照与命令复算，校验每一步散列、终态和事件全序列。内容导入与战斗恢复在同一事务内。

规则版本 2 使用 `island/squad.py::SquadEngine`。每个己方单位额外包含 `definition_id, ap, moved, block, hand, draw, discard`；顶层 ap 为 0、hand/draw/discard 为空，兼容存储列但不参与玩法。`initial` 为部署后、独立洗牌与抽牌前的快照，bootstrap 在回放时重新执行。`Engine.new/load/replay` 根据版本分派；旧版继续使用原解释器。

## JSON 契约

```json
{
  "schema_version": 1,
  "content": {
    "cards": [],
    "tactics": [],
    "enemies": [],
    "terrains": [],
    "modules": [],
    "connections": [],
    "levels": [],
    "decks": []
  },
  "battles": []
}
```

`content` 可以只包含需要更新的种类。创建、更新共用以下校验：

- ID：1..64 位 ASCII 字母、数字、下划线、短横线；名称 1..120 字。
- 单位等级 1 或 2；兵种 `cavalry / archer / flying / lancer`；生命 1..100；攻击和移动 0..100；射程 1..100。
- `art` 引用 `/assets/` 下的本地图片文件，不接受脚本或任意 URL。
- 模块尺寸 1..16，`cells` 可为空或稀疏填写；不允许重复或越界坐标。未列出的格子是无效区域，所有单位包括飞行单位都不能进入。`white` 表示有效白色地块，可以继续涂绘其他地形。
- 布局不能重叠；基地、召唤区域、出生点和传送两端必须落在可通行地图内。
- 新卡组 `config: {"size": 15, "rules_version": 2}`，`units` 中每个单位恰好 15 张行动卡，单位 ID 不重复，1..8 位成员；行动卡兵种须匹配。公共 `cards` 为空。
- 旧卡组 `config: {"size": 30}`，公共 cards 合计等于 size（允许 1..100），units 为空。保留用于旧版测试和存档。
- 删除父项时，模块自身格子等从属项级联删除；被卡组、布局、战斗引用的定义拒绝删除。

### 独立单位卡组与行动卡

```json
{
  "id": "my_squad", "name": "白槿编队",
  "config": {"size": 15, "rules_version": 2}, "cards": [],
  "units": [
    {"unit_id": "lancer1", "cards": [
      {"card_id": "strike", "count": 7}, {"card_id": "heavy", "count": 2},
      {"card_id": "guard", "count": 3}, {"card_id": "mend", "count": 2},
      {"card_id": "focus", "count": 1}
    ]}
  ]
}
```

行动卡示例：`{"id":"strike","name":"进击","cost":1,"kind":"strike","power":0,"range":0,"troop":"any"}`。

cost 为 0..3；kind 为 strike/heal/block/draw。攻击 power 为 0 时使用单位攻击力，否则为 1..100；其他效果 power 为 1..100。range 为 0..20；攻击 range 为 0 时使用单位射程与地形加成。troop 为 any 或四个兵种之一。draw 只抽所属单位牌库；block 仅格挡攻击伤害。decks.units 的 JSON 引用通过保存、删除、批量导入后的事务校验保护。

### 旧版主动技能

```json
{"id":"mend","name":"潮息","kind":"heal","power":3,"range":1}
```

`kind` 支持 `heal`（治疗己方）和 `strike`（攻击敌方，仍计算兵种倍率与 miss）。power 1..100，range 0..20。技能在旧版战斗消耗单位行动，不消耗 AP；治疗已满生命的目标会被拒绝。新规则只允许玩家通过行动卡进行攻击、治疗等操作。

### 地形效果

| 键 | 含义 |
| --- | --- |
| defense | 目标所在格固定减伤 |
| range_bonus | 攻击者所在格普通攻击射程增加 |
| attack_bonus | 攻击者基础伤害增加，先加后计算倍率 |
| enter_damage | 沿路径逐格扣血，途中死亡即停止 |
| turn_heal | 每个玩家新回合开始时恢复该格单位生命 |
| flying_passable | 覆盖飞行单位在该格的可通行性 |
| flying_cost | 覆盖飞行单位进入该格的移动消耗 |

数值为 0..20，flying_cost 为 1..20，flying_passable 为布尔值。地形新增只需写数据，规则引擎不识别具体 terrain ID；前端针对示例林地、高地、浅滩有额外装饰，新地形使用配置颜色显示。

### 连接点

网页在地图上点选两端，自动转换为各模块内坐标，并用连线显示通行方向。

```json
{
  "id":"gate","name":"潮汐渡口",
  "module_id":"west","x":1,"y":5,
  "target_module_id":"east","target_x":2,"target_y":5,
  "kind":"portal","bidirectional":true,
  "condition":{"turn":2}
}
```

坐标是各自模块内坐标，由关卡布局转换为全局坐标。`bridge / portal` 均在移动图中增加边，消耗目标地形的移动点。相邻模块自然接壤，远程连接需显式设置。condition 支持回合和已消灭波次条件。

### 关卡

```json
{
  "id":"coast","name":"白帆海岸","base_hp":20,"enemy_base_hp":20,"enabled":true,
  "config":{
    "victory":"eliminate","defeat":"base_destroyed",
    "max_turns":60,"survive_turns":10,"flying_miss":0.25,"initial_hand":5,
    "base_position":[0,3],"enemy_base_position":[7,3],
    "summon_cells":[[0,2],[1,2]]
  },
  "layout":[{"module_id":"west","x":0,"y":0},{"module_id":"east","x":4,"y":0}],
  "spawns":[
    {"id":"vanguard","wave":1,"enemy_id":"enemy_cavalry","x":6,"y":2,
     "trigger":{"turn":1},"behavior":"aggressive"},
    {"id":"support","wave":2,"enemy_id":"enemy_flying","x":7,"y":1,
     "trigger":{"turn":4,"after_wave":1},"behavior":"guard"}
  ]
}
```

victory 支持 `eliminate / survive / enemy_base`；defeat 当前支持 `base_destroyed`。trigger 条件按 AND 组合；after_wave 必须小于当前 wave，避免自身循环等待。回合达到时若出生点被占用，会在后续玩家/敌方阶段重试，不跳过整波。

## 事件与并发

每个事件包含 seq、turn、side、actor、action、target、from、to、damage、random、rule；某些事件还含 path、healed、multiplier、name。`damage` 记录真实扣除血量，`calculated_damage` 可保留减伤后理论值。位置不适用或不发生随机时对应字段为 null。

动作在内存中复制状态后执行，校验失败恢复状态、随机数、事件与命令。成功后单事务更新存档并追加事件与命令。写入前使用 `BEGIN IMMEDIATE`，比较 revision；陈旧客户端必须重新载入，防止两个终端/网页覆盖彼此动作。

## 本地 HTTP

- `GET /api/content`：全部定义；`GET /api/content/{kind}/{id}`：单条。
- `POST /api/content/{kind}`：校验并写入完整对象。
- `POST /api/map`：`{"content":{"modules":[],"connections":[],"levels":[]},"delete_connections":[]}`；仅提交修改的对象和待删除连接 ID。单事务应用完整草稿后统一校验关联，任何失败全部回滚；允许同时重选连接端点并擦除原端点。
- `DELETE /api/content/{kind}/{id}`：删除（请求 JSON `{}`）。
- `POST /api/battles`：`{"level":"coast","deck":"squad_starter","seed":7}`；省略 deck 时也使用独立卡组。
- `GET /api/battles`：存档目录；`GET /api/battles/{id}`：状态、事件、合法位置。
- `POST /api/battles/{id}/action`：`{"revision":0,"command":{"action":"play","unit":"u1","card":0,"target":"u5"}}`。免费移动使用 `{"action":"move","unit":"u1","pos":[2,1]}`，结束回合使用 `{"action":"end"}`。
- `POST /api/battles/{id}/auto`：`{"revision":0}`，执行玩家策略一步。
- `GET /api/battles/{id}/replay?through=3`：复算前 3 步；省略 through 复算全部。
- `POST /api/simulate`：games、seed、level、deck、player、enemy。
- `GET /api/export`、`POST /api/import`：完整 JSON。

HTTP 只用于本机客户端，限制 Host 和跨源写入；没有身份系统，不应作为公网服务部署。
