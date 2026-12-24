#pragma once

#include <string>

#include "ksm_plugin.h"

struct KSMCRpcOptions {
    bool enabled = false;
    std::string base_url;
    std::string key;
};

void ConfigureKSMCRpc(const KSMCRpcOptions& options);
const KSMCRpcOptions& CurrentKSMCRpcOptions();

class KSMCRpcPlugin final : public KSMPlugin {
public:
    const std::string& Id() const override;
    const std::vector<std::string>& Commands() const override;
    const std::vector<std::string>& Permissions() const override;
    nlohmann::json Handle(
        const std::string& command,
        const nlohmann::json& args,
        const KSMPluginContext& context
    ) override;
};
