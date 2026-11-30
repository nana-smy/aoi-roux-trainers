cmake_minimum_required(VERSION 3.20)
project(AoiRouxTrainersShell C CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

if(NOT DEFINED ENV{ZLIB_DIR})
    message(FATAL_ERROR "ZLIB_DIR 未设置（zlib 源码解包目录）")
endif()
set(ZLIB_DIR "$ENV{ZLIB_DIR}")

file(GLOB ZLIB_SOURCES "${ZLIB_DIR}/*.c")
list(FILTER ZLIB_SOURCES EXCLUDE REGEX "gz(lib|read|write|close)\\.c$")

add_executable(AoiRouxTrainersShell WIN32 main.cpp ${ZLIB_SOURCES} app.rc)

target_compile_options(AoiRouxTrainersShell PRIVATE /utf-8 /MT /O2 /EHsc /DUNICODE /D_UNICODE /W3)
target_compile_definitions(AoiRouxTrainersShell PRIVATE NOMINMAX)

if(DEFINED ENV{WV2_DIR})
    set(WV2_DIR "$ENV{WV2_DIR}")
else()
    message(FATAL_ERROR "WV2_DIR 未设置（WebView2 nuget 解包目录）")
endif()

target_include_directories(AoiRouxTrainersShell PRIVATE "${WV2_DIR}/build/native/include" "${ZLIB_DIR}")
target_link_libraries(AoiRouxTrainersShell PRIVATE
    "${WV2_DIR}/build/native/x64/WebView2LoaderStatic.lib")

set_target_properties(AoiRouxTrainersShell PROPERTIES OUTPUT_NAME "AoiRouxTrainersShell")
