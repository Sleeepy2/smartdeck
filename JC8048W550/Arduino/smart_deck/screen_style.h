#pragma once
#include "clock_faces.h"

struct ScreenStyle {
  enum Option { TwelveHour = 1, Date = 2, Weather = 4, Title = 8, Page = 16 };
  unsigned face = 0, size = 100, flags = Weather | Title | Page;
  uint16_t clockColor = 0xffff, background = 0, dateColor = 0xffff, weatherColor = 0xffff;

  bool has(Option option) const { return (flags & option) != 0; }
  static uint16_t rgb565(unsigned rgb) {
    return ((rgb >> 8) & 0xf800) | ((rgb >> 5) & 0x07e0) | ((rgb >> 3) & 0x001f);
  }
  bool load(const String &value) {
    unsigned f, s, options, clock, bg, date, weather;
    char extra;
    if (sscanf(value.c_str(), "%1u,%3u,%2u,%6x,%6x,%6x,%6x%c",
        &f, &s, &options, &clock, &bg, &date, &weather, &extra) != 7 ||
        f >= sizeof(clockWidths) || s < 60 || s > 140 || options > 31) return false;
    face = f;
    size = s;
    flags = options;
    clockColor = rgb565(clock);
    background = rgb565(bg);
    dateColor = rgb565(date);
    weatherColor = rgb565(weather);
    return true;
  }
};

static ScreenStyle screenStyle;
static String savedDisplay;
static int deckYear = 0, deckMonth = 0, deckDay = 0;

static int daysInDeckMonth(int year, int month) {
  const uint8_t days[] = {31,28,31,30,31,30,31,31,30,31,30,31};
  if (month == 2 && year % 4 == 0 && (year % 100 != 0 || year % 400 == 0)) return 29;
  return days[month - 1];
}

static void setDeckDate(int ymd) {
  int year = ymd / 10000, month = ymd / 100 % 100, day = ymd % 100;
  if (year < 2000 || year > 9999 || month < 1 || month > 12 ||
      day < 1 || day > daysInDeckMonth(year, month)) return;
  deckYear = year;
  deckMonth = month;
  deckDay = day;
}

static void nextDeckDay() {
  if (!deckYear || ++deckDay <= daysInDeckMonth(deckYear, deckMonth)) return;
  deckDay = 1;
  if (++deckMonth > 12) { deckMonth = 1; ++deckYear; }
}

static int deckClockHeight(int reserved) {
  int limit = int(screenWidth) - (screenStyle.has(ScreenStyle::TwelveHour) ? 16 : 0);
  int height = min(int(screenHeight * screenStyle.size / 300), limit * 64 / (screenStyle.face ? 222 : 262));
  return min(height, int(screenHeight) - reserved - 12);
}

// Join each pair of points with a filled strip and rounded ends.
static void clockDigit(int x, int y, int digit, int height) {
  const uint8_t *p = screenStyle.face == 1 ? digitalDigits[digit] : modernDigits[digit];
  int radius = max(1, int(clockWidths[screenStyle.face] * height / 128));
  uint16_t ink = screenStyle.clockColor;
  while (*p) {
    int count = *p++;
    int a = 0, b = 0;
    for (int i = 0; i < count; ++i) {
      int u = x + *p++ * height / 64;
      int v = y + *p++ * height / 64;
      if (i && (u != a || v != b)) {
        float scale = radius / hypotf(u - a, v - b);
        int dx = roundf((v - b) * scale), dy = roundf((a - u) * scale);
        gfx->fillTriangle(a+dx,b+dy, a-dx,b-dy, u+dx,v+dy, ink);
        gfx->fillTriangle(a-dx,b-dy, u-dx,v-dy, u+dx,v+dy, ink);
      }
      gfx->fillCircle(u, v, radius, ink);
      a = u;
      b = v;
    }
  }
}

static void sleepText(const char *text, int y, int size, uint16_t color) {
  int n = strlen(text);
  if (!n) return;
  size = min(size, max(1, int(screenWidth) / (6 * n)));
  gfx->setTextSize(size);
  gfx->setTextColor(color);
  gfx->setCursor((int(screenWidth) - n * 6 * size) / 2, y);
  gfx->print(text);
}

static void drawDeckClock(int top, int height) {
  bool twelve = screenStyle.has(ScreenStyle::TwelveHour);
  int hour = twelve ? (current_hour + 11) % 12 + 1 : current_hour;
  char time[6];
  snprintf(time, sizeof(time), "%02d:%02d", hour, current_minute);
  int suffix = twelve ? max(1, height / 48) : 0;
  int pixel = height / 8;
  int width = screenStyle.face ? 200 * height / 64 : 30 * pixel;
  int left = (int(screenWidth) - width - 16 * suffix) / 2;
  gfx->setTextColor(screenStyle.clockColor);
  if (!screenStyle.face) {
    gfx->setTextSize(pixel);
    gfx->setCursor(left, top);
    gfx->print(time);
  } else {
    const int positions[] = {0,46,0,114,160};
    for (int i = 0; i < 5; ++i) {
      if (i == 2) {
        for (int y : {22,42}) gfx->fillCircle(left + 100 * height / 64,
          top + y * height / 64, max(2, height / 18), screenStyle.clockColor);
      } else clockDigit(left + positions[i] * height / 64, top, time[i] - '0', height);
    }
  }
  if (twelve) {
    gfx->setTextSize(suffix);
    gfx->setCursor(left + width + 4 * suffix, top + height - 10 * suffix);
    gfx->print(current_hour < 12 ? "AM" : "PM");
  }
}
