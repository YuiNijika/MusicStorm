# MSVC localizes the /showIncludes prefix and emits it in the active code page.
# On Windows, CMake decodes child process output from that code page to UTF-8
# when ENCODING is omitted; forcing ENCODING UTF-8 bypasses the conversion and
# corrupts localized prefixes such as "注意: 包含文件: ". Re-probe with the
# default decoding and override the prefix used by the Ninja generator so
# header dependencies are not silently dropped.

if(NOT MSVC OR NOT CMAKE_GENERATOR MATCHES "^Ninja")
    return()
endif()

if(KASUMI_COMPILER_DEPENDENCIES_CHECKED)
    return()
endif()
set(KASUMI_COMPILER_DEPENDENCIES_CHECKED TRUE)

set(
    KASUMI_SHOWINCLUDES_PROBE_DIR
    "${CMAKE_BINARY_DIR}/CMakeFiles/KasumiShowIncludes"
)
file(MAKE_DIRECTORY "${KASUMI_SHOWINCLUDES_PROBE_DIR}")
file(WRITE "${KASUMI_SHOWINCLUDES_PROBE_DIR}/foo.h" "\n")
file(
    WRITE
    "${KASUMI_SHOWINCLUDES_PROBE_DIR}/main.c"
    "#include \"foo.h\"\nint main(){}\n"
)
execute_process(
    COMMAND
        "${CMAKE_CXX_COMPILER}"
        ${CMAKE_CXX_COMPILER_ID_ARG1}
        /nologo /showIncludes /c main.c
    WORKING_DIRECTORY "${KASUMI_SHOWINCLUDES_PROBE_DIR}"
    OUTPUT_VARIABLE KASUMI_SHOWINCLUDES_OUTPUT
    ERROR_QUIET
    RESULT_VARIABLE KASUMI_SHOWINCLUDES_RESULT
)

if(
    KASUMI_SHOWINCLUDES_RESULT EQUAL 0
    AND KASUMI_SHOWINCLUDES_OUTPUT MATCHES
        "(^|\n)([^:\n][^:\n]+:[^:\n]*[^: \n][^: \n]:?[ \t]+)([A-Za-z]:\\\\|\\./|\\.\\\\|/)"
)
    set(KASUMI_SHOWINCLUDES_PREFIX "${CMAKE_MATCH_2}")
    string(HEX "${KASUMI_SHOWINCLUDES_PREFIX}" KASUMI_SHOWINCLUDES_PREFIX_HEX)
    string(FIND "${KASUMI_SHOWINCLUDES_PREFIX_HEX}" "efbfbd" KASUMI_REPLACEMENT_INDEX)
    if(
        KASUMI_REPLACEMENT_INDEX EQUAL -1
        AND NOT CMAKE_CL_SHOWINCLUDES_PREFIX STREQUAL
            KASUMI_SHOWINCLUDES_PREFIX
    )
        set(CMAKE_CL_SHOWINCLUDES_PREFIX "${KASUMI_SHOWINCLUDES_PREFIX}")
    endif()
endif()
