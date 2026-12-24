// Small host harness for the same drawing routines compiled into the deck.
#include <algorithm>
#include <cassert>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <string>
using std::min;
using std::max;
using String = std::string;
uint32_t screenWidth, screenHeight;
int current_hour, current_minute;

struct Display {
  int x, y, scale;
  std::string text;
  void point(int a, int b) {
    assert(a >= 0 && a < int(screenWidth) && b >= 0 && b < int(screenHeight));
  }
  void fillTriangle(int a,int b,int c,int d,int e,int f,uint16_t) {
    point(a,b); point(c,d); point(e,f);
  }
  void fillCircle(int a,int b,int r,uint16_t) {
    point(a-r,b-r); point(a+r,b+r);
  }
  void setTextSize(int value) { assert(value > 0); scale = value; }
  void setTextColor(uint16_t) {}
  void setCursor(int a,int b) { point(a,b); x = a; y = b; }
  void print(const char *s) {
    point(x + 6 * scale * int(strlen(s)) - 1, y + 8 * scale - 1);
    text += s;
  }
} display;
Display *gfx = &display;
#include "../JC8048W550/Arduino/smart_deck/screen_style.h"

int main() {
  assert(screenStyle.load("2,80,31,ff0000,0000ff,00ff00,ffffff"));
  assert(screenStyle.clockColor == 0xf800 && screenStyle.background == 31);
  assert(screenStyle.dateColor == 0x07e0 && screenStyle.weatherColor == 65535);
  assert(!screenStyle.load("6,80,31,ff0000,0000ff,00ff00,ffffff"));
  assert(!screenStyle.load("1,80,32,ff0000,0000ff,00ff00,ffffff"));
  assert(!screenStyle.load("bad"));
  assert(screenStyle.face == 2 && screenStyle.size == 80);
  setDeckDate(20240228); nextDeckDay();
  assert(deckMonth == 2 && deckDay == 29);
  nextDeckDay();
  assert(deckMonth == 3 && deckDay == 1);
  setDeckDate(21000228); nextDeckDay();
  assert(deckMonth == 3 && deckDay == 1);
  setDeckDate(20261231); nextDeckDay();
  setDeckDate(20271399);
  assert(deckYear == 2027 && deckMonth == 1 && deckDay == 1);
  for (auto width : {320,480,800,1024}) {
    screenWidth = width;
    screenHeight = width == 320 ? 240 : width == 480 ? 320 : width == 800 ? 480 : 600;
    for (int face=0; face<6; ++face) for (int size=60; size<=140; size+=5)
    for (int twelve : {0,1}) for (int reserved : {0, screenHeight >= 400 ? 160 : 144}) {
      screenStyle.face = face;
      screenStyle.size = size;
      screenStyle.flags = twelve;
      int height = deckClockHeight(reserved);
      assert(height > 0 && height + reserved <= int(screenHeight));
      for (int h : {0,12,23}) for (int m=0; m<10; ++m) {
        current_hour = h;
        current_minute = m;
        display.text.clear();
        drawDeckClock((int(screenHeight) - height)/2, height);
        if (twelve) assert(display.text.find(h < 12 ? "AM" : "PM") != String::npos);
      }
    }
  }
}
