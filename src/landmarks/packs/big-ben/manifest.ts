import { defineLandmarkPack } from "../../packTypes";

export default defineLandmarkPack({
  sdkVersion: 1,
  id: "big-ben",
  category: "skyline",
  color: "#d4a017",
  // Elizabeth Tower, Westminster, London
  longitude: -0.1245,
  latitude: 51.4997,
  flyDistance: 540,
  flyHeading: 55,
  flyPitch: -20,
  flyDuration: 2.4,
  labelHeight: 112,
  lookHeight: 42,
  modelHeading: 188, // axis parallel to the Thames bank, origin at complex centre, hotspots near features, bank-parallel, centre pivot, bank angle // palace axis runs NNE-SSW: Victoria Tower is SSW of Elizabeth Tower
  hasInspection: true,
  previewFrame: {
    pos: [320, 180, -160], look: [0, 36, -10],
  },
  author: {
    name: "Remy",
  },
  locales: {
    en: {
      name: "Big Ben (Elizabeth Tower)",
      place: "Westminster, London, UK",
      completed: "1859",
      blurb:
        "The 96 m clock tower of the Palace of Westminster, designed by Augustus Pugin and Charles Barry in Gothic Revival style. Its Great Bell — Big Ben — has marked London time since 1859, and the four opal-glass dials glow over the Thames at night.",
      specs: {
        Height: "96 m",
        "Clock dials": "6.9 m across, 312 pieces of opal glass each",
        "Great Bell": "13.5 tonnes",
        Architects: "Charles Barry & Augustus Pugin",
      },
    },
    "zh-CN": {
      name: "大本钟（伊丽莎白塔）",
      place: "英国 · 伦敦威斯敏斯特",
      completed: "1859 年",
      blurb:
        "威斯敏斯特宫 96 米高的钟楼，由查尔斯·巴里与奥古斯都·普金以哥特复兴风格设计。塔内大钟“大本钟”自 1859 年起为伦敦报时，四面乳白玻璃表盘入夜后在泰晤士河上发光。",
      specs: {
        "塔高": "96 米",
        "表盘": "直径 6.9 米，每面 312 块乳白玻璃",
        "大钟": "重 13.5 吨",
        "建筑师": "查尔斯·巴里 与 奥古斯都·普金",
      },
    },
    ja: {
      name: "ビッグ・ベン（エリザベス・タワー）",
      place: "イギリス・ロンドン、ウェストミンスター",
      completed: "1859年",
      blurb:
        "ウェストミンスター宮殿の96mの時計塔。チャールズ・バリーとオーガスタス・ピュージンがゴシック・リヴァイヴァル様式で設計した。大鐘「ビッグ・ベン」は1859年からロンドンの時を告げ、4面の乳白ガラスの文字盤は夜、テムズ川の上に光る。",
      specs: {
        "高さ": "96 m",
        "文字盤": "直径6.9 m、各312枚の乳白ガラス",
        "大鐘": "13.5トン",
        "建築家": "チャールズ・バリー＆オーガスタス・ピュージン",
      },
    },
  },
  photo: {
    image: "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/99/Palace_of_Westminster_and_Elizabeth_Tower_20250522.jpg/960px-Palace_of_Westminster_and_Elizabeth_Tower_20250522.jpg",
    page: "https://commons.wikimedia.org/wiki/File:Palace_of_Westminster_and_Elizabeth_Tower_20250522.jpg",
    credit: "Photo: Domob / Wikimedia Commons · CC BY-SA 4.0",
    alt: "Panorama of the Palace of Westminster and Elizabeth Tower from across the Thames",
  },
  hotspots: [
    {
      id: "big-ben-clock-dial",
      category: "engineering",
      position: [14, 52, -102],
      focusDistance: 70,
      focusHeading: 55,
      focusPitch: -14,
      locales: {
        en: {
          name: "The Great Clock Dials",
          summary: "Four 6.9 m opal-glass dials, each set in an iron frame with 312 pieces of glass.",
          description:
            "Designed by Edmund Beckett Denison, the clock mechanism is famed for its accuracy: its rate is fine-tuned by adding or removing old pennies on the pendulum. The dials were the largest in the world when completed in 1859.",
          funFact: "Each dial carries a Latin inscription: 'O Lord, keep safe our Queen Victoria the First'.",
        },
        "zh-CN": {
          name: "大钟表盘",
          summary: "四面直径 6.9 米的乳白玻璃表盘，每面由 312 块玻璃拼成，嵌在铁框中。",
          description:
            "机芯由埃德蒙·贝克特·丹尼森设计，以精准著称：走时快慢靠在钟摆上增减旧便士硬币微调。1859 年建成时，这四面表盘是世界上最大的。",
          funFact: "每面表盘下都有一句拉丁铭文：“主啊，保佑我们的维多利亚一世女王。”",
        },
        ja: {
          name: "大時計の文字盤",
          summary: "直径6.9mの乳白ガラスの文字盤が4面、各312枚のガラスを鉄枠にはめ込んでいる。",
          description:
            "機構はエドマンド・ベケット・デニソンが設計し、その正確さで知られる。進み遅れは振り子に古いペニー硬貨を載せ外しして微調整する。1859年の完成当時、世界最大の文字盤だった。",
          funFact: "各文字盤の下にはラテン語の銘文「主よ、我らがヴィクトリア女王一世を守りたまえ」がある。",
        },
      },
    },
    {
      id: "big-ben-great-bell",
      category: "history",
      position: [-14, 64, -102],
      focusDistance: 75,
      focusHeading: 55,
      focusPitch: -16,
      locales: {
        en: {
          name: "Big Ben, the Great Bell",
          summary: "The 13.5-tonne bell inside the belfry that gives the tower its nickname.",
          description:
            "Strictly, 'Big Ben' is the bell, not the tower — the tower was renamed the Elizabeth Tower in 2012 for Queen Elizabeth II's Diamond Jubilee. The bell cracked in 1859 and has been struck with a lighter hammer ever since, giving it its distinctive tone.",
          funFact: "The first bell cracked during testing and was melted down; the second cracked two months after installation.",
        },
        "zh-CN": {
          name: "大本钟——塔内大钟",
          summary: "钟楼内重 13.5 吨的大钟，整座塔的绰号正源于它。",
          description:
            "严格说“大本钟”是钟、不是塔——塔在 2012 年伊丽莎白二世钻石庆典时改名为伊丽莎白塔。大钟 1859 年开裂，此后改用较轻的锤敲击，造就了它独特的音色。",
          funFact: "第一口钟在测试时开裂被回炉；第二口装上两个月后也裂了。",
        },
        ja: {
          name: "ビッグ・ベン（大鐘）",
          summary: "鐘楼内の13.5トンの大鐘。塔の愛称はこの鐘に由来する。",
          description:
            "厳密には「ビッグ・ベン」は鐘の名で、塔は2012年にエリザベス2世のダイヤモンド・ジュビリーを記念してエリザベス・タワーと改名された。鐘は1859年にひび割れ、以来軽いハンマーで打たれ、独特の音色になった。",
          funFact: "最初の鐘は試験中に割れて溶かし直され、二代目も設置から2か月でひびが入った。",
        },
      },
    },
    {
      id: "big-ben-ayrton-light",
      category: "secret",
      position: [12, 92, -120],
      focusDistance: 60,
      focusHeading: 55,
      focusPitch: -12,
      locales: {
        en: {
          name: "The Ayrton Light",
          summary: "The lantern above the belfry, lit whenever Parliament sits after dark.",
          description:
            "Installed in 1885 at the request of Queen Victoria so she could see from Buckingham Palace whether Parliament was sitting at night. It is named after Acton Smee Ayrton, First Commissioner of Works.",
          funFact: "The light was also intended as a navigation beacon for ships on the Thames.",
        },
        "zh-CN": {
          name: "艾尔顿灯",
          summary: "钟楼顶上的灯笼，议会夜间开会时点亮。",
          description:
            "1885 年应维多利亚女王要求安装，这样她在白金汉宫就能看见议会是否在夜间开会。灯以时任工程大臣阿克顿·斯米·艾尔顿命名。",
          funFact: "这盏灯最初也打算给泰晤士河上的船只做航行信标。",
        },
        ja: {
          name: "アイルトン・ライト",
          summary: "鐘楼の上のランタン。議会が夜に開かれると点灯する。",
          description:
            "1885年、ヴィクトリア女王の要望で設置された。バッキンガム宮殿から議会が夜に開かれているか見えるようにするためで、名は当時の公共事業大臣アクトン・スミー・アイルトンに由来する。",
          funFact: "この灯はテムズ川を行く船の航行標識も兼ねるはずだった。",
        },
      },
    },
    {
      id: "big-ben-palace-front",
      category: "wonder",
      position: [36, 16, 0],
      focusDistance: 320,
      focusHeading: 70,
      focusPitch: -16,
      locales: {
        en: {
          name: "Palace of Westminster River Front",
          summary: "The Gothic Revival river front, rebuilt after the fire of 1834.",
          description:
            "After fire destroyed the old palace in 1834, Charles Barry and Augustus Pugin rebuilt it in Perpendicular Gothic Revival style, with the Victoria Tower at the south end and the clock tower at the north. It is a UNESCO World Heritage Site.",
          funFact: "Pugin, who designed the interiors and detailing, called the palace 'all Grecian, sir; Tudor details on a classic body'.",
        },
        "zh-CN": {
          name: "威斯敏斯特宫河岸立面",
          summary: "1834 年大火后重建的哥特复兴式河岸立面。",
          description:
            "1834 年大火烧毁旧宫后，查尔斯·巴里与奥古斯都·普金以垂直哥特复兴风格重建：南端是维多利亚塔，北端是钟楼。整组建筑是联合国教科文组织世界遗产。",
          funFact: "负责内饰与细节的普金评价这座宫殿：“全是希腊式的，先生；古典的骨架上贴着都铎细节。”",
        },
        ja: {
          name: "ウェストミンスター宮殿の川側正面",
          summary: "1834年の火災後に再建されたゴシック・リヴァイヴァルの川側ファサード。",
          description:
            "1834年の火災で旧宮殿が焼けた後、チャールズ・バリーとオーガスタス・ピュージンが垂直ゴシック・リヴァイヴァル様式で再建した。南端にヴィクトリア・タワー、北端に時計塔を置く。ユネスコ世界遺産。",
          funFact: "内装と細部を担当したピュージンはこの宮殿を「全部ギリシャ式ですよ。古典の体にチューダー様式の細部を付けただけだ」と評した。",
        },
      },
    },
  ],
});
