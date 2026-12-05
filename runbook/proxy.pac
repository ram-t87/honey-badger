// PAC: иностранные площадки идут через туннель на Render, остальное напрямую.
// Прокси слушает 127.0.0.1:1080, его поднимает connect.sh.

var PROXY = "SOCKS5 127.0.0.1:1080; SOCKS 127.0.0.1:1080; DIRECT";

// Домены, которые режет провайдер или которые нужны только через зарубежный выход.
var TUNNEL = [
  "render.com",
  "linkedin.com",
  "licdn.com",
  "ashbyhq.com",
  "greenhouse.io",
  "lever.co",
  "workable.com",
  "wellfound.com",
  "angel.co",
  "remoteok.com",
  "weworkremotely.com",
  "himalayas.app",
  "jobicy.com",
  "arbeitnow.com",
  "indeed.com",
  "glassdoor.com",
  "djinni.co",
  "dou.ua",
  "upwork.com",
  "toptal.com",
  "arc.dev",
  "gun.io",
  "remote.co",
  "justremote.co",
  "flexjobs.com",
  "stackoverflow.com",
  "google.com",
  "googleapis.com",
  "gstatic.com"
];

function isPlainHostName_(host) {
  return host.indexOf(".") === -1;
}

function dnsDomainIs(host, domain) {
  return host.length >= domain.length &&
         host.substring(host.length - domain.length) === domain;
}

function FindProxyForURL(url, host) {
  host = host.toLowerCase();
  if (isPlainHostName_(host) || host === "localhost" || host === "127.0.0.1") {
    return "DIRECT";
  }
  for (var i = 0; i < TUNNEL.length; i++) {
    var d = TUNNEL[i];
    if (host === d || dnsDomainIs(host, "." + d)) {
      return PROXY;
    }
  }
  return "DIRECT";
}
