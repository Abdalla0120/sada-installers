# The site's security policy forbids building code from strings. soffice.js does it in two places (Emscripten's embind);
# this swaps both for the plain-closure form that Emscripten itself writes with -sDYNAMIC_EXECUTION=0. Reads src\soffice.js, writes patched\soffice.js.
$src = Join-Path $PSScriptRoot 'src'; $dst = Join-Path $PSScriptRoot 'patched'; New-Item -ItemType Directory -Force $dst | Out-Null
$u = New-Object Text.UTF8Encoding $false; $t = [IO.File]::ReadAllText("$src\soffice.js", $u)
function Swap([string]$a, [string]$b) { $i = $script:t.IndexOf($a); if ($i -lt 0 -or $script:t.IndexOf($a, $i + 1) -ge 0) { throw "expected once: $a" }; $script:t = $script:t.Replace($a, $b) }
Swap 'let[args,invokerFnBody]=createJsInvoker(argTypes,isClassMethodFunc,returns,isAsync);args.push(invokerFnBody);var invokerFn=newFunc(Function,args)(...closureArgs);' @'
var invokerFn=function(...a){checkArgCount(a.length,minArgs,expectedArgCount,humanName,throwBindingError);var destructors=needsDestructorStack?[]:null;var wired=[];if(isClassMethodFunc)wired.push(argTypes[1]["toWireType"](destructors,this));for(var i=0;i<expectedArgCount;++i)wired.push(argTypes[i+2]["toWireType"](destructors,a[i]));var rv=cppInvokerFunc(cppTargetFunc,...wired);if(needsDestructorStack){runDestructors(destructors)}else{for(var i=isClassMethodFunc?1:2;i<argTypes.length;++i){if(argTypes[i].destructorFunction!==null)argTypes[i].destructorFunction(wired[isClassMethodFunc?i-1:i-2])}}if(returns)return argTypes[0]["fromWireType"](rv)};
'@.Trim()
$i = $t.IndexOf('var functionBody=`return function (obj, func, destructorsRef, args) {'); $e = 'var invokerFunction=newFunc(Function,params)(...args);'; $k = $t.IndexOf($e, $i); if ($i -lt 0 -or $k -lt 0) { throw 'method caller not found' }
$t = $t.Remove($i, $k + $e.Length - $i).Insert($i, @'
var invokerFunction=function(obj,func,destructorsRef,args){var offset=0;var list=[];for(var i=0;i<argCount;++i){list.push(types[i].readValueFromPointer(args+offset));offset+=types[i].argPackAdvance}var rv=kind===1?Reflect.construct(func,list):kind===0?func.call(obj,...list):func.call(...list);if(!retType.isVoid)return emval_returnValue(retType,destructorsRef,rv)};
'@.Trim())
if ($t.Contains('newFunc(Function')) { throw 'one is left' }
[IO.File]::WriteAllText("$dst\soffice.js", $t, $u); "patched, $($t.Length) characters"
