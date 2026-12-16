#pragma once

#include <windows.h>

#include <filesystem>
#include <memory>
#include <optional>
#include <string>
#include <vector>

#include <kasumi/platform/ksm_win32_resource_provider.h>

class KSMFileSystem;
class KSMWebResourceProvider;

namespace musicstorm {

struct WebContent {
  std::filesystem::path web_root;
  std::vector<KSMWin32ResourceDescriptor> resource_descriptors;
  std::shared_ptr<KSMWebResourceProvider> web_resources;
};

bool PrepareWebContent(HINSTANCE instance, HWND window,
                       const std::optional<std::filesystem::path> &requested_root,
                       WebContent &content, std::wstring &error);
std::shared_ptr<KSMFileSystem> CreateApplicationFileSystem(
    const std::filesystem::path &local_data, const WebContent &content);

} // namespace musicstorm
