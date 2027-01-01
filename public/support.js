// 問い合わせ先が決まっていれば（contact.js の CONTACT_URL）、「準備中」の文をボタンに替える。
// 読み込めなかったときは「準備中」のまま残り、押せないボタンは出ない
if (/^https:\/\//.test(CONTACT_URL)) {
  document.getElementById('contact').href = CONTACT_URL;
  document.getElementById('open').hidden = false;
  document.getElementById('soon').hidden = true;
}
