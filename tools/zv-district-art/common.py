"""和村庄工程那套画用同一批颜色和小零件（tools/zv-village-art/common.py），镇上的东西才是一家人。"""
import os, sys, importlib.util
_p = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'zv-village-art', 'common.py')
_s = importlib.util.spec_from_file_location('zv_village_common', _p); _m = importlib.util.module_from_spec(_s); _s.loader.exec_module(_m)
globals().update({k: v for k, v in vars(_m).items() if not k.startswith('__')})
