import math
from pathlib import Path
from statistics import stdev
from tempfile import TemporaryDirectory
import unittest

from .jobs import write
from .report_jobs import check_distribution, result


class TimingChecks(unittest.TestCase):
    def test_middle_two_sample_sd_and_nearest_rank_p95(self):
        observations = [20,*range(1,20)]
        stats = dict(count=20, mean=10.5, max=20, min=1, median=10.5, sd=stdev(observations), p95=19)
        check_distribution(stats,observations,"test")
        for key in stats:
            with self.assertRaisesRegex(ValueError,"Summary"):
                check_distribution({**stats,key:stats[key]+.001},observations,"test")
        for invalid in [0,-1,math.inf,math.nan,True]:
            with self.assertRaises(ValueError):
                check_distribution(stats,[*observations,invalid],"test")

    def test_unavailable_warm_summary_and_single_observation(self):
        check_distribution(None,[],"test")
        check_distribution(dict(count=1,mean=3,min=3,max=3,sd=0,median=3,p95=3),[3],"test")
        with self.assertRaises(ValueError):
            check_distribution({},[],"test")

    def test_active_or_duplicated_run_is_not_accepted(self):
        with TemporaryDirectory() as tmp:
            directory = Path(tmp)/"rust-01"
            for n in (0,2):
                write(directory.parent/"results.json", dict(schema="rg-benchmark/1",
                      runs=[dict(dir=directory.name)]*n))
                with self.assertRaisesRegex(ValueError,"one finished timing record"):
                    result(directory)
