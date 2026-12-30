/** Promo Motion - service worker: klik ikon ekstensi membuka studio di tab penuh. */
chrome.action.onClicked.addListener(() => {
  chrome.tabs.create({ url: chrome.runtime.getURL("index.html") });
});
