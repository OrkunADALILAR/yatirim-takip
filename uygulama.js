/* Uygulama kabuğu: çevrimdışı çalışma ve ana ekrana ekleme.
   iPad'de Safari sekmesi ile ana ekrandaki uygulamanın hafızası ayrıdır. Kayıtlar yanlış yere girilmesin diye
   Safari sekmesinde program yerine kurulum adımları gösterilir. */
window.YATIRIM_APP = true;
if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
if (navigator.standalone === false) {
  window.YATIRIM_KURULUM = true;
  addEventListener('DOMContentLoaded', () => {
    document.body.innerHTML = `<main class="setup"><img src="icon-180.png" alt="" width="96" height="96"><h1>Yatırım Takip'i iPad'inize ekleyin</h1>
      <ol><li>Safari'nin <b>Paylaş</b> düğmesine dokunun (yukarı oklu kare).</li><li><b>Ana Ekrana Ekle</b>'yi seçin. Görünmüyorsa listeyi aşağı kaydırın.</li><li><b>Web Uygulaması Olarak Aç</b> seçeneği varsa açık kalsın, <b>Ekle</b>'ye dokunun.</li><li>Uygulamayı ana ekrandaki simgesinden açın.</li></ol>
      <p>Kayıtlarınız yalnızca o uygulamanın içinde, bu cihazın hafızasında tutulur.</p></main>`;
  });
}
