cmake_minimum_required(VERSION 3.20)
project(AoiRouxTrainersShell C CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

add_executable(AoiRouxTrainersShell WIN32 main.cpp miniz.c app.rc)

target_compile_options(AoiRouxTrainersShell PRIVATE /utf-8 /MT /O2 /EHsc /DUNICODE /D_UNICODE /W3)
target_compile_definitions(AoiRouxTrainersShell PRIVATE NOMINMAX)

if(DEFINED ENV{WV2_DIR})
    set(WV2_DIR "$ENV{WV2_DIR}")
else()
    message(FATAL_ERROR "WV2_DIR 未设置（WebView2 nuget 解包目录）")
endif()

target_include_directories(AoiRouxTrainersShell PRIVATE "${WV2_DIR}/build/native/include")
target_link_libraries(AoiRouxTrainersShell PRIVATE
    "${WV2_DIR}/build/native/x64/WebView2LoaderStatic.lib")

set_target_properties(AoiRouxTrainersShell PROPERTIES OUTPUT_NAME "AoiRouxTrainersShell")
