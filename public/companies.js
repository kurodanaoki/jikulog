// 最初から入っている企業カード。
// 会社の公式サイトや開示書類、求人サイトの会社概要を2026-12-22に確認し、自分の文で短くまとめたもの。
// 年収や締切は変わりやすいので、あえて載せていない。
const STARTER = [
  { id: 's-sakura',   name: 'さくらインターネット', field: 'クラウド・データセンター', place: '大阪（本社）・東京', url: 'https://www.sakura.ad.jp/',
    biz: '国内の自社データセンターで、クラウドやAI向けの計算基盤を提供する。' },
  { id: 's-nintendo', name: '任天堂', field: 'ゲーム', place: '京都（本社）・東京', url: 'https://www.nintendo.co.jp/',
    biz: '家庭用ゲーム機と、そのゲームソフトを開発・販売する。' },
  { id: 's-cybozu',   name: 'サイボウズ', field: 'ソフトウェア', place: '東京（本社）', url: 'https://cybozu.co.jp/',
    biz: '業務アプリを作れるkintoneなど、チームの仕事を助けるソフトを作る。' },
  { id: 's-teamlab',  name: 'チームラボ', field: 'デジタル制作', place: '東京（本社）', url: 'https://www.team-lab.com/',
    biz: '企業のアプリやWebサイトの開発と、デジタルアートの展示を手がける。' },
  { id: 's-optage',   name: 'オプテージ', field: '通信', place: '大阪（本社）', url: 'https://optage.co.jp/',
    biz: '光回線のeo光や携帯のmineoを運営する、関西電力グループの通信会社。' },
  { id: 's-hatena',   name: 'はてな', field: 'Webサービス', place: '京都・東京', url: 'https://hatena.co.jp/',
    biz: 'はてなブログの運営のほか、マンガビューワやサーバー監視サービスを開発する。' },
  { id: 's-kayac',    name: '面白法人カヤック', field: '広告・制作', place: '鎌倉（本社）・横浜', url: 'https://www.kayac.com/',
    biz: '広告などの企画制作、ゲーム、eスポーツ、地域づくりの事業を手がける。' },
  { id: 's-sky',      name: 'Sky', field: 'ソフトウェア', place: '東京（本社）', url: 'https://www.skygroup.jp/',
    biz: '自社の業務用ソフトの開発に加え、組込みや業務システムの開発・検証を行う。' },
];
