/* Compile against the Windows SDK for each MeshAgent architecture. */
#include <winsock2.h>
#include <windows.h>
#include <netioapi.h>
#include <pdh.h>
#include <pdhmsg.h>
#include <psapi.h>
#include <tlhelp32.h>
#include <stddef.h>
#define CHECK(name, expression) typedef char check_##name[(expression) ? 1 : -1]
#define OFFSET(field, expected) CHECK(field, offsetof(MIB_IF_ROW2, field) == expected)
CHECK(table, offsetof(MIB_IF_TABLE2, Table) == 8);
CHECK(row, sizeof(MIB_IF_ROW2) == 1352);
OFFSET(InterfaceGuid, 12);
OFFSET(Alias, 28);
OFFSET(Description, 542);
OFFSET(Type, 1128);
OFFSET(InterfaceAndOperStatusFlags, 1152);
OFFSET(OperStatus, 1156);
OFFSET(TransmitLinkSpeed, 1192);
OFFSET(ReceiveLinkSpeed, 1200);
OFFSET(InOctets, 1208);
OFFSET(OutOctets, 1280);
CHECK(pdh_path, offsetof(PDH_COUNTER_INFO_W, szFullPath) == 24 + 2 * sizeof(void *));
CHECK(pdh_double, offsetof(PDH_FMT_COUNTERVALUE, doubleValue) == 8);
CHECK(process_entry_size, sizeof(PROCESSENTRY32W) == (sizeof(void*) == 8 ? 568 : 556));
CHECK(process_name, offsetof(PROCESSENTRY32W, szExeFile) == (sizeof(void*) == 8 ? 44 : 36));
CHECK(process_threads, offsetof(PROCESSENTRY32W, cntThreads) == (sizeof(void*) == 8 ? 28 : 20));
CHECK(process_parent, offsetof(PROCESSENTRY32W, th32ParentProcessID) == (sizeof(void*) == 8 ? 32 : 24));
CHECK(process_memory, sizeof(PROCESS_MEMORY_COUNTERS_EX) == (sizeof(void*) == 8 ? 80 : 44));
CHECK(process_working_set, offsetof(PROCESS_MEMORY_COUNTERS_EX, WorkingSetSize) == (sizeof(void*) == 8 ? 16 : 12));
CHECK(process_private, offsetof(PROCESS_MEMORY_COUNTERS_EX, PrivateUsage) == (sizeof(void*) == 8 ? 72 : 40));
CHECK(process_io, offsetof(IO_COUNTERS, ReadTransferCount) == 24);
CHECK(service_entry, sizeof(ENUM_SERVICE_STATUS_PROCESSW) == (sizeof(void*) == 8 ? 56 : 44));
CHECK(service_status, offsetof(ENUM_SERVICE_STATUS_PROCESSW, ServiceStatusProcess) == 2*sizeof(void*));
CHECK(service_pid, offsetof(SERVICE_STATUS_PROCESS, dwProcessId) == 28);
CHECK(service_start, offsetof(QUERY_SERVICE_CONFIGW, dwStartType) == 4);

#ifdef RUN_PROBE
#include <stdio.h>
#include <stdlib.h>
int main(void) {
    PMIB_IF_TABLE2 table;
    PDH_HQUERY query;
    DWORD mask = GetLogicalDrives(), volumes = 0;
    for (DWORD i = 0; i < 26; i++) {
        WCHAR root[] = L"A:\\";
        ULARGE_INTEGER total, freeBytes;
        root[0] += (WCHAR)i;
        if ((mask & (1UL << i)) && GetDriveTypeW(root) == DRIVE_FIXED &&
            GetDiskFreeSpaceExW(root, NULL, &total, &freeBytes)) volumes++;
    }
    if (GetIfTable2(&table) != NO_ERROR) return 1;
    printf("GetIfTable2 rows=%lu, fixed volumes=%lu\n", table->NumEntries, volumes);
    FreeMibTable(table);
    if (PdhOpenQueryW(NULL, 0, &query) != ERROR_SUCCESS) return 2;
    PDH_HCOUNTER wildcard;
    PDH_STATUS error = PdhAddEnglishCounterW(query, L"\\PhysicalDisk(*)\\% Idle Time", 0, &wildcard);
    DWORD bytes = 0, chars = 0;
    PDH_COUNTER_INFO_W *info = NULL;
    WCHAR *paths = NULL;
    if (!error && PdhGetCounterInfoW(wildcard, FALSE, &bytes, NULL) == PDH_MORE_DATA) {
        info = malloc(bytes);
        if (info && !PdhGetCounterInfoW(wildcard, FALSE, &bytes, info) &&
            PdhExpandWildCardPathW(NULL, info->szFullPath, NULL, &chars, 0) == PDH_MORE_DATA) {
            paths = malloc(chars * sizeof(WCHAR));
            if (paths && !PdhExpandWildCardPathW(NULL, info->szFullPath, paths, &chars, 0)) {
                for (WCHAR *p = paths; *p; p += wcslen(p) + 1) {
                    if (wcsstr(p, L"(_Total)")) continue;
                    PDH_HCOUNTER counter;
                    PDH_FMT_COUNTERVALUE sample;
                    if (PdhAddCounterW(query, p, 0, &counter)) continue;
                    PdhRemoveCounter(wildcard);
                    if (!PdhCollectQueryData(query)) {
                        Sleep(750);
                        if (!PdhCollectQueryData(query) &&
                            !PdhGetFormattedCounterValue(counter, PDH_FMT_DOUBLE | PDH_FMT_NOCAP100, NULL, &sample) &&
                            sample.CStatus <= 1) {
                            printf("PhysicalDisk idle=%.2f via localized English wildcard\n", sample.doubleValue);
                            free(paths); free(info); PdhCloseQuery(query);
                            return 0;
                        }
                    }
                    break;
                }
            }
        }
    }
    printf("PhysicalDisk probe unavailable: add=0x%08lx, infoBytes=%lu, pathChars=%lu\n", error, bytes, chars);
    free(paths); free(info); PdhCloseQuery(query);
    return 3;
}
#endif
