# 讓模型寫圖樣與地圖

[English](../en/models.md) | 繁體中文 | [所有文件](README.md)

`pixel-hexmap/prompt` 讓語言模型寫出一份圖樣、排出整張地圖,或是從一段文字讀出房子的房間:有系統訊息、回答的 JSON Schema,以及讀取回答的函式。它自己不連線。這裡的模型跑在你自己的電腦上,由相容 OpenAI 的伺服器提供,例如 llama.cpp;其他服務還需要金鑰。別把自己的金鑰寫進給別人開的網頁,打開的人都讀得到;改由你的伺服器轉送。

<!-- examples/model.ts#ask -->
```ts
async function answerOf({ system, schema }: { system: string; schema: object }, question: string): Promise<unknown> {
  const response = await fetch('http://localhost:8080/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'your-model',
      max_tokens: 8192,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: question },
      ],
      response_format: { type: 'json_schema', json_schema: { name: 'answer', schema } },
    }),
  });
  if (!response.ok) throw new Error(`The model answered ${response.status}.`);
  const text: string = (await response.json()).choices[0].message.content;
  return JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
}
```

## 圖樣

使用者訊息由名稱與描述組成。

<!-- examples/model.ts#look -->
```ts
import { hexScene } from 'pixel-hexmap/draw';
import { LOOK_PROMPTS, lookFromAnswer, lookQuestion } from 'pixel-hexmap/prompt';

const question = lookQuestion({ name: 'Glass desert', desc: 'Sand melted into glass that glows at night.' });
const glass = lookFromAnswer(await answerOf(LOOK_PROMPTS.parts, question), 'parts');

const scene = hexScene({
  cols: 3,
  rows: 2,
  cells: [0, 1, 1, 0, 1, 0],
  looks: ['desert', glass?.recipe ?? 'barren'],
});
if (glass) console.log(glass.description);
```

做法有兩種。`parts` 是從現成的小圖裡挑、再換顏色,小模型也做得到。`shapes` 是模型自己把東西畫出來,需要大一點的模型;schema 沒有限制形狀的數量,請求要設 `max_tokens`。用 `parts` 做的圖樣想重做一份時,把它現在用的零件寫進 `lookQuestion` 的 `partsNow`,模型就會被要求換別的。

`lookFromAnswer` 收的是解析過的回答,裡面寫了什麼都可以;不是 JSON 的文字要自己接住。`recipe` 是圖樣,`description` 是模型用自己的話說明看起來如何。讀不懂的會略過,模型自己畫的東西在地面上看不清楚也會略過,所以配方的 `props` 可能是空的。只有讀不到地面顏色時才會是 `null`。

## 地圖

使用者訊息就是「這張地圖要有什麼」,怎麼說都行,模型看得懂的語言都可以。

<!-- examples/model.ts#map -->
```ts
import { mapFromAnswer, mapPrompt } from 'pixel-hexmap/prompt';

const size = { cols: 32, rows: 20 };
const words = 'A snowy plain with a lone castle in the north-east corner. A road runs from the castle to a small town in the south-west.';
const planned = mapFromAnswer(await answerOf(mapPrompt(size), words), size);

if (planned) console.log(planned.plan);
const winter = planned && hexScene(planned.map);
```

模型寫的是哪裡有什麼,`mapFromAnswer` 把它畫成格子:地形的邊界不會是直線,路與河會接到要去的地方,城牆在河穿過的地方會留缺口。`map` 的 `style` 是模型挑的風格,`plan` 是模型用自己的話說明哪裡有什麼,`things` 列出它放上去的每樣東西、名稱,以及看得到它的格子(最中間的排最前面),可以拿來標名字,或放你遊戲裡的地點。同一份回答每次、在每種瀏覽器都畫出同一張。兩個函式要給同樣的大小;schema 沒有限制每樣東西有幾個點,請求要設 `max_tokens`。回答寫到上限被截斷就不是 JSON,`JSON.parse` 會丟出錯誤,要自己接住,再問一次或把上限調高。

讀不懂的一樣會略過;沒有剩下任何東西可以放,或是讀不到整張地圖的底色地形時,才會是 `null`。

量過的是 32 × 20 與 36 × 22 格的地圖,模型從 26B 起;更小的模型會漏掉一部分要求。提示裡的地形與風格都是套件內建的名字,只有 `snow` 在那裡叫 `tundra`;地圖不會帶新的圖樣。

## 有設定的世界

已經寫好的世界設定,不管一頁還是很多頁,也能變成地圖:上面是設定提到的城鎮、土地、河與湖。要問兩次。第一次問地圖畫的是什麼、圖上有哪些東西;第二次問每樣東西在哪裡。兩次的使用者訊息都是設定的原文。設定很長時,把它放在前面、`system` 的內容接在同一則訊息的後面:有些模型要這樣才會先想再答。長設定整份給,不如只給講到地點在哪裡、相隔多遠的段落:挑得出來就只給那些原文,地圖會比較準。

<!-- examples/model.ts#world -->
```ts
import { scopeFromAnswer, scopePrompt, worldFromAnswer, worldPrompt } from 'pixel-hexmap/prompt';
import { sentenceOf, worldMap } from 'pixel-hexmap/random';

const setting = `
Harrowgate is a walled city on the Harrow, which comes from the mountains in the east and flows into the western sea.
Saltmouth, its harbour, is a day's ride down the river. Between the two there is farmland, and north of it the Kings' Wood.
`;
const scope = scopeFromAnswer(await answerOf(scopePrompt(), setting));
const told = scope && worldFromAnswer(await answerOf(worldPrompt(scope), setting), scope);

const duchy = told && worldMap({ world: told.world, cellSize: scope.across / 160 });
if (duchy) for (const problem of [...told.problems, ...duchy.problems]) console.warn(sentenceOf(problem));
```

模型不寫任何一格:它照設定的說法,寫一樣東西離另一樣多遠、在哪個方向,再由 [`worldMap`](random-maps.md#已經有設定的世界) 造出土地。所以地圖多大都可以,回答也不會因此變長。畫的是什麼,模型從 `SCALES` 的兩種裡挑:故事會走遍的世界(`world`),或故事都待在裡面的一座城鎮(`town`)。`scope.across` 是那種地圖一開始橫跨多遠,800 公里或 5000 公尺,`scope.unit` 就是 `km` 或 `m`。世界裡有更遠的東西,地圖會跟著變大,所以不管哪個世界,`worldMap` 的 `cellSize` 都給一樣的就好:用 5 公里,世界再大,城鎮旁邊的村子也有自己的一格。一張地圖最多一百萬格,`frameFor(world, cellSize)` 會在造出來之前先算好它的 `frame`。只想畫其中一個地方,就把名字給 `scopePrompt`,例如 `scopePrompt('the old school')`;不想讓它挑,就把比例給它,例如 `scopePrompt(undefined, 'world')`。城鎮、學校、太空站的地圖,[地點之間不會是荒野](random-maps.md#已經有設定的世界)。

模型不一定每次都挑對,所以另外有兩道檢查,都不必問模型:

- `isTownOfMore(scope)`:第一次的回答只有一座城鎮,設定裡卻還提到外面的東西,就是 `true`。這時用 `scopePrompt(undefined, 'world')` 再問一次;本來就指定要畫那座城鎮的話不用。第二次的回答有兩個以上的地方、或兩塊以上的地,而且不全在這座城鎮裡,才用它,不然用第一次的。列成地方的大半是這座城鎮裡的建築時,那還是同一座城鎮。
- `fittedScope(answer, scope)`:把第二次的回答交給它,它回傳讀這份回答要用的 `scope`。城鎮裡的地點像房間一樣靠得很近時(例如學校、太空站),它的 `across` 會變成 1000 公尺。設定寫某個東西比城鎮地圖的範圍還遠時(例如走兩小時才到的礦場),它會變成世界的 `scope`。之後的 `worldFromAnswer` 或 `toldFromAnswer` 都用它回傳的,不用原本的 `scope`。

回答裡一個地點都沒有時,`scopeFromAnswer` 才會是 `null`;模型沒給地圖名字的話,就用第一個地點的名字。`scope` 的內容在問第二次之前都可以改,由你的遊戲改或讓玩家改:換掉名字、把 `across` 加大讓範圍變廣、把 `sea` 設成 `[]` 就不要海。`scope.places` 的每個地點都附上裡面有哪些地方的名字(`inside`),也就是單獨畫那個地點時會出現的東西;其中設定沒說在哪座城鎮、由模型放在最可能那座的,名字另外列在 `scope.guessed`,最好告訴玩家。模型有時會漏列幾個。`scope.outside` 是不在這張圖上的地方。設定沒說海在哪一邊時,`sea` 是 `null`,海會放在靠海的地點那一側。`scope.style` 是那個世界的房子最像哪一種風格,可以當地圖的 `style`;設定看不出來時是 `null`。每種風格是什麼樣子,`STYLE_SUBJECTS` 各有一句。`scope.contradictions` 是設定裡自相矛盾的地方,`told.problems` 是沒辦法照原文放上去的東西,用 `sentenceOf` 把每一條變成一句英文,可以給玩家看,也可以交回給模型。`told.problems` 裡只有 `name`、`from`、`other`、`stop` 是名字,而且一定是 `scope` 裡有的,其餘是數字和固定的字;`duchy.problems` 的名字則來自 `told.world`,模型可能在那裡自己多加了地點、湖或河。和 `scope` 以外的東西有關的問題,不會列在 `told.problems` 裡。`scope.contradictions` 是整句話,帶有設定的原文,設定不能外流時別寫進紀錄檔。`told.places` 是每個地點的一句說明,順序和 `duchy.places` 相同;`told.lands` 和 `told.lakes` 是各塊土地(領地、樹林、山脈)和各座湖的名字,土地的順序和 `duchy.grounds` 相同,也就是可以標名字的那幾格。這三份清單的每一項都有 `guess`:設定沒說它在參照物的哪個方向、換一邊放也說得通時是 `true`,模型自己寫了方向也一樣;`guesses` 列出補出來的是方向(`direction`)還是距離(`distance`)。`words` 是模型抄下來的設定原文,設定不能外流時,這一欄也不能。`told.outside` 是要去圖外的那些地方,該從哪個方向離開。地點、土地或湖離第一個地點超過地圖寬度的一倍半時,也不在圖上,同樣列在這裡,並用 `at` 附上它本來會在的座標;`told.problems` 會用 `too-far` 記下它的 `distance` 和 `direction`,流向那裡的河會流出地圖。這樣的地點如果在 `worldFromTold` 的第三個參數裡有座標(下面會說),就還是會在圖上。

想讓玩家修正模型讀到的內容,就把 `worldFromAnswer` 拆成兩步。`const table = toldFromAnswer(answer, scope)` 是一張沒有座標的表:設定說每樣東西離哪一個多遠、在哪個方向。兩者之一是湖時,`distance` 算到岸邊;其他土地都算到中心。地點的 `in` 是它在哪一塊土地裡,寫的是那塊地的名字;哪一塊都不在是 `null`,回答沒說就沒有這一欄。它和 `where` 並用,位置仍然看 `where`:設定有寫的照設定,離那塊地的中心最遠到半徑的兩倍;沒寫的部分就讓步,把地點放進那塊地。只有 `in`、沒有別的,就放在那塊地裡的某處。設定寫得比兩倍還遠的,會列在 `worldFromTold` 的 `problems` 裡。湖和城鎮都只以同一座山定位、又沒說兩者的關係時,城鎮的點可能落在湖裡,`worldMap` 會把它移到最近的乾地。`worldFromTold(table, scope)` 照表放好,要重放幾次都可以,不用再問模型。可以選的值也都有匯出:土地的 `height`、`cover` 看 `HEIGHTS` 和 `COVERS`,`radius` 看 `SIZES`,地點的 `kind`、`by` 看 `SITES` 和 `WATERS`(`footbridge`、`bridge`、`great_bridge` 會變成 `worldMap` 的 `bridge`,`ferry` 會變成 `spot`,`ship` 會變成 `spot`,`by` 是一種水時就停在水上(`afloat`),`large_building` 會變成 `castle`);`scope.between` 看 `BETWEEN`,是地點之間有什麼。`coversOf(scope.between)` 會去掉不適合這種地圖的 `cover`:整片土地都是人造的,才能選 `built`(蓋滿);其他地圖會當成 `grass`,並列在 `worldFromTold` 的 `problems` 裡。土地的 `radius` 可以是數字,也可以是 `SIZES` 裡的一種大小;用大小的話,玩家改了 `scope.across` 它會跟著變。`landRadius(land.radius, scope.across)` 會換算成數字。認不得的字當成 `medium`,並列在 `worldFromTold` 的 `problems` 裡。玩家改過或加上的項目不要帶 `words`,那一欄是設定的原文。`words.direction` 或 `words.distance` 是空字串時,旁邊的值是模型或套件補的;玩家只改了另一個,就把這個空字串留著。設定和模型都沒說距離時,地點之間用的是 `scope.across` 的 `USUAL_OFF` 倍。新增的東西也要把名字加進 `scope`,刪掉的就一併拿掉,因為問題是照那裡的名字列的。`table.problems` 只列讀回答時誤讀的地方,放不好的東西在 `worldFromTold` 的 `problems` 裡。

改動之後,只有相關的東西該動。第三個參數是已經定下來的點,用名字對應,座標照 `world`:`worldFromTold(table, scope, new Map([['Saltmouth', { x: -90, y: 40 }]]))`。其他東西照原文的說法從那裡重新排,所以「在它北邊十公里」的村子會跟著走。

- 不該動的東西,也把舊的點一起給,照原值不要四捨五入;不給就可能換位置。
- 所有東西都從第一個地點量起;它本身照別的東西來放時(例如中間的一塊地),就從那個東西量起。只想移動它,就把其他東西的點全部給進來。
- `scope.sea` 是 `null`、第一次的 `world.sea` 又有方向時,把那些方向填進去,不然海可能換邊。第一次是空的就維持 `null`:`[]` 是完全沒有海,也沒有島。
- `worldMap` 要給第一張地圖的 [`frame`](random-maps.md#已經有設定的世界);地圖變大過就給它有過的每一個。
- 地點、土地和湖同名時,給的點依這個順序只算第一個的。要各自固定,就取不同的名字。

`guess` 仍然只看設定;定下來的點和設定的說法不合時,會列出 `not-as-said`。改動之後,島和島上的港口也可能列出來,因為放的時候就把它們移到一起了。

地點越多,第二次的回答越長,`max_tokens` 要留夠。一張圖最多 40 個地點、14 塊土地、8 座湖、8 條河;地點先放設定說了在哪裡的。

`scope.named` 是圖上每樣東西的名字,後面再接模型說在裡面、圖上卻沒有的:可能是放不下,偶爾是把家族或教派當成了地點。你沒有給它看的段落裡的名字不會有。想告訴玩家哪些沒放進去,記得連各地點的 `inside` 一起比對,那些名字也不在圖上。

城鎮裡面有什麼要另外問,一座問一次。`townPrompt('Harrowgate')` 問它的城區、建築和有名字的地方、緊鄰的土地,還有幾座橋,使用者訊息一樣是整份設定;`townFromAnswer(answer, 'Harrowgate')` 讀回答。`townPrompt` 的第二個參數可以給這個地點的 `inside`,也就是已經知道裡面有的名字。每個城區都有種類(`kind`,`QUARTER_KINDS` 其中之一)和 `kindFrom`:`setting` 是設定說了那裡有什麼,`guess` 是設定沒說,由模型挑最可能的。每樣東西都有在城的哪一邊(`side`)和多外面(`out`),設定沒寫是 null;靠哪種水(`by`),沒有是 `none`;從別的東西怎麼過來(`near`),有方位(`direction`)和幾公尺(`metres`),設定寫幾分鐘的另外有 `minutes`。建築和有名字的地方還有在哪一區(`in`),和它自己是不是過水的地方(`crossing`):`footbridge`、`bridge`、`great_bridge` 或 `ferry`,其他都是 null。沒有名字的橋和渡船不會列在這裡。`bridges` 是設定裡寫的座數(最多 50),有沒有算進這些橋不一定。`words` 是模型抄下來的設定原文,值是模型自己補的就沒有,設定不能外流時這一欄也不能。回答讀不懂時 `townFromAnswer` 給 null;模型能選的值列在 `QUARTER_SUBJECTS`、`CROSSINGS`、`OUTS`、`TOWN_COVERS`、`GROUND_SIZES`。`rest` 是不在任何城區的房子是哪一種(`REST_KINDS`),沒說就是 null。這裡面沒有座標:[`closerWorld`](closer.md) 的 `towns` 要的 `at` 由你自己算。

## 房子

一段說明房子配置的文字,可以變成它的[房間](rooms.md)。使用者訊息就是那段文字,`housePrompt` 要的是這棟房子叫什麼。

<!-- examples/model.ts#house -->
```ts
import { houseFromAnswer, housePrompt, roomsFromTold } from 'pixel-hexmap/prompt';
import { housePlan } from 'pixel-hexmap/rooms';

const text = `
Ground floor: a taproom with four round tables, four chairs at each. The bar is at its east end, with no wall between.
Behind the kitchen is the office, which has no other door. Two guest rooms upstairs.
A passage leads from the cellar to the old mill.
`;
const inn = houseFromAnswer(await answerOf(housePrompt('The Lantern'), text), text);
const rooms = inn && roomsFromTold(inn);
const lantern = rooms && housePlan({ rooms, style: 'medieval' });
```

模型只寫下文字裡說的:有哪些房間、在哪一層、是哪一種,以及文字提到的家具、大小、位置、相連和出口。其餘由 `housePlan` 補上。

- `houseFromAnswer` 也要那段文字,用來比對名稱。房間的 `isCopied` 是 false,表示文字裡沒有這個名稱,可以問玩家。回答裡一間房都沒有時是 null。
- `problems` 說明哪些沒有採用:不存在的種類、樓層或東西,房子裡沒有的另一間房,多到放不下的房間。內容是英文,會帶到那段文字裡的字,和那段文字一樣要保密。
- 讀回來的 `floor` 照一般人的算法:街道的高度是 1,上面是 2,地下是 -1。`roomsFromTold` 換成平面圖的樓層,地面是 0。閣樓(`attic`)排在所有有號碼的樓層上面,屋頂上的(`roof`)再上面一層,院子(`yard`)在地面。
- 房間的 `id` 就是名稱,同名的從第二間起加上數字。想用自己的 `id`,就寫 `roomsFromTold(inn, ids)`,照 `inn.rooms` 的順序每間給一個。
- 房子裡放不下的,在 [`missingIn`](rooms.md#房間裡有什麼) 和 [`missingWays`](rooms.md#房間怎麼相連)。
- 最多讀 40 間,每間 14 種東西、4 處相連、4 個出口。平方英尺、坪和疊的 `size` 會換成平方公尺。整棟的 `size` 只供參考,平面圖照各間房間來排。

問一次就把平面圖或房間存起來:再問一次,名稱和種類可能不同。`THING_SUBJECTS` 說明每一種能指定的東西是什麼,就像 `ROOM_SUBJECTS` 說明房間。
