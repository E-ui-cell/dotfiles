@echo off
doskey ls=dir /OGD /b $*
doskey l=dir /OGD /W $*
doskey ll=dir /OGD /Q $*
doskey clear=cls
doskey nano=notepad $*
doskey ai=aichat $*
doskey aic=aichat -r %%code%% $*
  
