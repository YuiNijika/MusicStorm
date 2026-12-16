#pragma once

#include <windows.h>

namespace musicstorm {

const wchar_t *ApplicationWindowTitle();
bool RegisterApplicationWindow(HINSTANCE instance);
HWND CreateApplicationWindow(HINSTANCE instance);

} // namespace musicstorm
