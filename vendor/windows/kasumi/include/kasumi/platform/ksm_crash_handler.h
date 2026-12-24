#pragma once

#include <windows.h>

#include <string>

struct KSMCrashHandlerOptions {
  bool enabled = true;
  bool dialog = true;
  bool stack_trace = true;
  std::wstring log_path;
  std::wstring application_name;
  std::wstring application_version;
};

class KSMCrashHandler final {
public:
  KSMCrashHandler() = delete;

  static bool Install(const KSMCrashHandlerOptions &options = {});
  static void Uninstall();
  static bool installed() noexcept;
  static std::wstring DefaultLogPath();
};
