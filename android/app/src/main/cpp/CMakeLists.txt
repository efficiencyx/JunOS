cmake_minimum_required(VERSION 3.31)
project(junllama LANGUAGES C CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

include(FetchContent)
include(ExternalProject)

# pinned by commit. a tag can move, a sha can't
FetchContent_Declare(llama
    GIT_REPOSITORY https://github.com/ggml-org/llama.cpp
    GIT_TAG 3f4c934b9534bc311f8cc3ed8259e6c58455ac91 # b13362
    SOURCE_SUBDIR none)
FetchContent_Declare(vulkan_headers
    GIT_REPOSITORY https://github.com/KhronosGroup/Vulkan-Headers
    GIT_TAG ca4ece43971296ea761ab4d80425b2bdc142db71 # vulkan-sdk-1.4.370.0
    SOURCE_SUBDIR none)
FetchContent_Declare(opencl_headers
    GIT_REPOSITORY https://github.com/KhronosGroup/OpenCL-Headers
    GIT_TAG 6fe718c31a45fe25151362a72ef041c3a1047cbd # v2026.05.29
    SOURCE_SUBDIR none)
FetchContent_Declare(opencl_icd_loader
    GIT_REPOSITORY https://github.com/KhronosGroup/OpenCL-ICD-Loader
    GIT_TAG b7bd2803acc779c03d96588e9ca9e9568a18698a # v2026.05.29
    SOURCE_SUBDIR none)
FetchContent_MakeAvailable(llama vulkan_headers opencl_headers opencl_icd_loader)

# link-only ICD loader, built outside the packed dir ON PURPOSE.
# the phone's own /vendor libOpenCL.so is the one that loads
set(icd_dir ${CMAKE_BINARY_DIR}/opencl-icd)
ExternalProject_Add(opencl_icd
    SOURCE_DIR ${opencl_icd_loader_SOURCE_DIR}
    BINARY_DIR ${icd_dir}
    CMAKE_ARGS
        -DCMAKE_TOOLCHAIN_FILE=${CMAKE_TOOLCHAIN_FILE}
        -DANDROID_ABI=${ANDROID_ABI}
        -DANDROID_PLATFORM=${ANDROID_PLATFORM}
        -DANDROID_STL=${ANDROID_STL}
        -DCMAKE_BUILD_TYPE=Release
        -DCMAKE_MAKE_PROGRAM=${CMAKE_MAKE_PROGRAM}
        -DOPENCL_ICD_LOADER_HEADERS_DIR=${opencl_headers_SOURCE_DIR}
        -DBUILD_TESTING=OFF
        -DENABLE_OPENCL_LAYERINFO=OFF
    BUILD_BYPRODUCTS ${icd_dir}/libOpenCL.so
    INSTALL_COMMAND "")

set(OpenCL_INCLUDE_DIR ${opencl_headers_SOURCE_DIR} CACHE PATH "" FORCE)
set(OpenCL_LIBRARY ${icd_dir}/libOpenCL.so CACHE FILEPATH "" FORCE)
# the NDK ships vulkan_core.h but no vulkan.hpp, and the two have to
# come from the same header release or vulkan.hpp static_asserts
set(Vulkan_INCLUDE_DIR ${vulkan_headers_SOURCE_DIR}/include CACHE PATH "" FORCE)
find_program(Vulkan_GLSLC_EXECUTABLE glslc PATHS ${ANDROID_NDK}/shader-tools/${ANDROID_HOST_TAG} NO_DEFAULT_PATH)

set(BUILD_SHARED_LIBS ON)
set(LLAMA_BUILD_COMMON ON)
set(LLAMA_BUILD_TESTS OFF)
set(LLAMA_BUILD_TOOLS OFF)
set(LLAMA_BUILD_EXAMPLES OFF)
set(LLAMA_BUILD_SERVER OFF)
set(LLAMA_BUILD_APP OFF)
set(LLAMA_OPENSSL OFF)
set(LLAMA_SUBPROCESS OFF)
set(GGML_NATIVE OFF)
set(GGML_BACKEND_DL ON)
set(GGML_CPU_ALL_VARIANTS ON)
set(GGML_CPU_KLEIDIAI ON)
set(GGML_OPENMP OFF)
set(GGML_LLAMAFILE OFF)
set(GGML_VULKAN ON)
set(GGML_OPENCL ON)
set(GGML_OPENCL_USE_ADRENO_KERNELS ON)
set(GGML_OPENCL_USE_ADRENO_BIN_KERNELS OFF)
add_subdirectory(${llama_SOURCE_DIR} llama EXCLUDE_FROM_ALL)
add_dependencies(ggml-opencl opencl_icd)

# llama.cpp sends every lib to its own bin/, AGP only packs this dir
set(cpu_variants armv8.0_1 armv8.2_1 armv8.2_2 armv8.6_1 armv9.0_1 armv9.2_1 armv9.2_2)
list(TRANSFORM cpu_variants PREPEND ggml-cpu-android_)
foreach(lib llama llama-common ggml ggml-base ggml-vulkan ggml-opencl ${cpu_variants})
    set_target_properties(${lib} PROPERTIES LIBRARY_OUTPUT_DIRECTORY ${CMAKE_LIBRARY_OUTPUT_DIRECTORY})
endforeach()

add_library(junllama SHARED jun_llama.cpp)
target_link_libraries(junllama PRIVATE llama llama-common ggml android log)
# llama_decode is deprecated for llama_process, which wants a batch type common/ doesn't speak yet
target_compile_options(junllama PRIVATE -Wall -Wextra -Wno-unused-parameter -Wno-deprecated-declarations)
