#pragma once
#include <WiFi.h>
#include <WiFiUdp.h>
#include <Preferences.h>
#include <mbedtls/gcm.h>
#include <mbedtls/md.h>
#include <esp_system.h>

// A single paired PC. The USB-only provisioning record lives outside the SD config.
class DeckWifi : public Stream {
  static constexpr uint16_t port = 43851;
  struct Settings {
    char ssid[33], password[65];
    uint8_t key[32];
  } settings{};
  WiFiServer server{port};
  WiFiUDP udp;
  WiFiClient peer;
  mbedtls_gcm_context gcm;
  bool enabled = false, serving = false, hello = false, active = false;
  uint32_t lastRx = 0, lastTx = 0, retry = 0, tx = 0, rx = 0;
  uint8_t incoming[1042], outgoing[1042], plain[1024];
  size_t used = 0, pos = 0, count = 0;

  bool mac(const uint8_t *data, size_t len, uint8_t *result) {
    return mbedtls_md_hmac(mbedtls_md_info_from_type(MBEDTLS_MD_SHA256),
                           settings.key, 32, data, len, result) == 0;
  }
  static void iv(uint8_t *nonce, uint32_t seq) {
    for (int i = 11; i >= 8; --i, seq >>= 8) nonce[i] = seq;
  }
  bool sendFrame(const uint8_t *data, size_t n) {
    uint8_t nonce[12] = {1};
    iv(nonce, tx++);
    outgoing[0] = n >> 8;
    outgoing[1] = n;
    if (!tx || mbedtls_gcm_crypt_and_tag(&gcm, MBEDTLS_GCM_ENCRYPT, n,
        nonce, 12, nullptr, 0, data, outgoing + 2, 16, outgoing + 2 + n) ||
        peer.write(outgoing, n + 18) != n + 18) {
      stopPeer();
      return false;
    }
    lastTx = millis();
    return true;
  }
  bool fill(size_t target) {
    if (used < target) {
      int n = peer.read(incoming + used, target - used);
      if (n > 0) used += n;
    }
    return used == target;
  }
  void pump() {
    if (!peer.connected() || millis() - lastRx > (active ? 12000u : 3000u)) {
      stopPeer();
      return;
    }
    if (active && millis() - lastTx >= 3000 && !sendFrame(plain, 0)) return;
    if (pos < count || !peer.available()) return;
    if (!hello) {
      if (!fill(16)) return;
      esp_fill_random(incoming + 16, 16);
      uint8_t secret[32];
      if (!mac(incoming, 32, secret) ||
          mbedtls_gcm_setkey(&gcm, MBEDTLS_CIPHER_ID_AES, secret, 256) ||
          peer.write(incoming + 16, 16) != 16) return stopPeer();
      hello = true;
      used = tx = rx = 0;
      return;
    }
    if (used < 2 && !fill(2)) return;
    size_t n = (incoming[0] << 8) | incoming[1];
    if (n > sizeof(plain)) return stopPeer();
    if (!fill(n + 18)) return;
    uint8_t nonce[12] = {};
    iv(nonce, rx++);
    if (!rx || mbedtls_gcm_auth_decrypt(&gcm, n, nonce, 12, nullptr, 0,
        incoming + 2 + n, 16, incoming + 2, plain)) return stopPeer();
    active = true;
    lastRx = millis();
    used = pos = 0;
    count = n;
  }
  static bool decode(const String &hex, uint8_t *out, size_t limit) {
    if (hex.length() % 2 || hex.length() > limit * 2) return false;
    for (size_t i = 0; i < hex.length(); i += 2) {
      if (!isxdigit(hex[i]) || !isxdigit(hex[i + 1])) return false;
      *out++ = strtoul(hex.substring(i, i + 2).c_str(), nullptr, 16);
    }
    return true;
  }
 public:
  void begin() {
    mbedtls_gcm_init(&gcm);
    setTimeout(1500);
    Preferences prefs;
    if (!prefs.begin("deckwifi", true)) return;
    enabled = prefs.getBytes("pair", &settings, sizeof(settings)) == sizeof(settings);
    prefs.end();
    if (enabled) {
      WiFi.persistent(false);
      WiFi.mode(WIFI_STA);
      WiFi.begin(settings.ssid, settings.password);
      retry = millis();
    }
  }
  bool configure(const String &command) {
    Settings next{};
    bool forget = command == "WIFI_FORGET";
    if (!forget) {
      int a = command.indexOf(':', 9), b = command.indexOf(':', a + 1);
      if (a <= 9 || b < 0 || command.length() != b + 65 ||
          !decode(command.substring(9, a), (uint8_t*)next.ssid, 32) ||
          !decode(command.substring(a + 1, b), (uint8_t*)next.password, 64) ||
          !decode(command.substring(b + 1), next.key, 32)) return false;
    }
    Preferences prefs;
    if (!prefs.begin("deckwifi", false)) return false;
    bool ok = forget ? prefs.clear() : prefs.putBytes("pair", &next, sizeof(next)) == sizeof(next);
    prefs.end();
    return ok;
  }
  void stopPeer() {
    peer.stop();
    active = hello = false;
    used = pos = count = 0;
  }
  bool connected() const { return active; }
  void poll() {
    if (!enabled) return;
    if (WiFi.status() != WL_CONNECTED) {
      if (serving) {
        stopPeer();
        udp.stop();
        server.end();
        serving = false;
      }
      if (millis() - retry > 20000) { retry = millis(); WiFi.reconnect(); }
      return;
    }
    if (!serving) {
      if (!udp.begin(port)) return;
      server.begin();
      serving = true;
    }
    int bytes = udp.parsePacket();
    if (bytes) {
      uint8_t query[20], reply[32];
      if (bytes == 20 && udp.read(query, 20) == 20 && !memcmp(query, "SDW1", 4) &&
          mac(query, 20, reply)) {
        udp.beginPacket(udp.remoteIP(), udp.remotePort());
        udp.write(reply, 32);
        udp.endPacket();
      } else udp.flush();
    }
    if (!peer.connected()) {
      if (active || hello || used) stopPeer();
      peer = server.available();
      if (!peer) return;
      peer.setNoDelay(true);
      lastTx = lastRx = millis();
    }
    pump();
  }
  int available() override {
    if (active && pos == count) pump();
    return count - pos;
  }
  int read() override { return available() ? plain[pos++] : -1; }
  int peek() override { return available() ? plain[pos] : -1; }
  void flush() override {}
  size_t write(uint8_t c) override { return write(&c, 1); }
  size_t write(const uint8_t *data, size_t len) override {
    size_t done = 0;
    while (active && done < len) {
      size_t n = min(size_t(1024), len - done);
      if (!sendFrame(data + done, n)) break;
      done += n;
    }
    return done;
  }
};
